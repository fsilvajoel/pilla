import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../../app.module";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { configureApp } from "./configure-app";
import type { ApiEnv } from "./env";
import { type AdminAgent, loginAsAdmin } from "./test-admin-agent";

// E17-F03 (E17 D3): busca global. CPFs e nomes fictícios.
const env: ApiEnv = { host: "127.0.0.1", port: 3000, databaseUrl: "postgres://u:p@127.0.0.1:1/pilla" };
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const ANA = uuid(1);
const JOAO = uuid(2);
const SEM_CPF = uuid(3);
const ANA_CPF = "52998224725";
const JOAO_CPF = "11144477735";

type Hit = { readonly kind: string; readonly id: string; readonly label: string; readonly detail: string };

let client: PGlite;
let app: INestApplication;
let baseUrl: string;
let admin: AdminAgent;

beforeAll(async () => {
  const migrated = await migratedTestDb();
  client = migrated.client;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env, { outboxPoller: false })] })
    .overrideProvider(DATABASE_HANDLE)
    .useValue({ db: migrated.db, close: () => Promise.resolve() })
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  app.useLogger(false);
  await app.listen(0, "127.0.0.1");
  baseUrl = await app.getUrl();
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  admin = await loginAsAdmin(baseUrl, client);
  for (const table of ["lending.installments", "lending.loans", "people.persons"]) {
    await client.query(`delete from ${table}`);
  }
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone) values
       ($1, 'Ana Conceição', $4, '+5511987654321'),
       ($2, 'João Ana Lima', $5, '+5511987654302'),
       ($3, 'Beto Importado', null, '+5511987654303')`,
    [ANA, JOAO, SEM_CPF, ANA_CPF, JOAO_CPF],
  );
});

async function seedLoan(id: string, number: string, personId: string, status: string): Promise<void> {
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, $2, $3, 'INSTALLMENT', $4, 100000, 500, 3, 'MONTH', 1, '2026-11-30', '2026-11-10',
        '2026-11-10', $5, 200, 0, 0, 100)`,
    [id, number, personId, status, uuid(900)],
  );
}

async function search(q: string): Promise<{ status: number; results: Hit[]; text: string }> {
  const res = await admin.get("/api/v1/search").query({ q });
  const body = res.body as { results?: Hit[] };
  return { status: res.status, results: body.results ?? [], text: res.text };
}

describe("GET /api/v1/search", () => {
  it("A1: finds a person by partial name ignoring case and accents", async () => {
    const found = await search("CONCEICAO");
    expect(found.status).toBe(200);
    expect(found.results.map((hit) => hit.id)).toEqual([ANA]);
    expect(found.results[0]).toMatchObject({ kind: "person", label: "Ana Conceição" });
  });

  it("A2: finds by CPF with or without mask and never returns the whole CPF", async () => {
    for (const q of [ANA_CPF, "529.982.247-25"]) {
      const found = await search(q);
      expect(found.results.map((hit) => hit.id)).toEqual([ANA]);
      expect(found.results[0]?.detail).toBe("CPF final 725");
      expect(found.text).not.toContain(ANA_CPF);
    }
    const byName = await search("ana");
    expect(byName.text).not.toContain(ANA_CPF);
    expect(byName.text).not.toContain(JOAO_CPF);
  });

  it("A3: finds a loan by number with the person name and status", async () => {
    await seedLoan(uuid(10), "2026-0001", ANA, "ACTIVE");
    const found = await search("2026-0001");
    expect(found.results).toEqual([
      { kind: "loan", id: uuid(10), label: "2026-0001", detail: "Ana Conceição · Ativo" },
    ]);
  });

  it("A4: puts exact matches first, then people, then loans, and cuts at 8", async () => {
    const byName = await search("ana");
    expect(byName.results.map((hit) => hit.id)).toEqual([ANA, JOAO]);
    const exact = await search("ana conceicao");
    expect(exact.results.map((hit) => hit.id)).toEqual([ANA]);

    await seedLoan(uuid(10), "2026-0001", ANA, "ACTIVE");
    const mixed = await search("2026-0001");
    expect(mixed.results.map((hit) => hit.kind)).toEqual(["loan"]);

    for (let n = 0; n < 10; n++) {
      await client.query("insert into people.persons (id, full_name, phone) values ($1, $2, '+5511987654399')", [
        uuid(100 + n),
        `Maria ${String(n)}`,
      ]);
    }
    const many = await search("maria");
    expect(many.results).toHaveLength(8);
  });

  it("A4: an exact loan number comes before people that match partially", async () => {
    await client.query("update people.persons set full_name = 'Pessoa 2026-0002' where id = $1", [JOAO]);
    await seedLoan(uuid(10), "2026-0002", ANA, "PAID_OFF");
    const found = await search("2026-0002");
    expect(found.results.map((hit) => hit.kind)).toEqual(["loan", "person"]);
  });

  it("A5: rejects q shorter than 2 or longer than 60 characters, and requires an admin session", async () => {
    for (const q of ["a", " a ", "x".repeat(61)]) {
      const res = await admin.get("/api/v1/search").query({ q });
      expect(res.status).toBe(400);
      expect((res.body as { code: string }).code).toBe("VALIDATION_FAILED");
    }
    expect((await admin.get("/api/v1/search")).status).toBe(400);
    expect((await request(baseUrl).get("/api/v1/search").query({ q: "ana" })).status).toBe(401);
  });

  it("A6: a person without CPF shows up by name with a dash in the detail", async () => {
    const found = await search("beto");
    expect(found.results).toEqual([{ kind: "person", id: SEM_CPF, label: "Beto Importado", detail: "—" }]);
  });

  it("does not treat % and _ as wildcards", async () => {
    expect((await search("%%")).results).toEqual([]);
  });
});
