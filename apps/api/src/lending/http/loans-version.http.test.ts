import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { loanDetailResponse } from "@pilla/schemas";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

// E10-F11: a versão real da linha no detalhe do contrato e o If-Match das ações (RFC-004 §6).
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(3);
const DRAFT_A = uuid(11);
const DRAFT_B = uuid(12);

let client: PGlite;
let admin: AdminAgent;
let app: INestApplication;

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
  admin = await loginAsAdmin(await app.getUrl(), client);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  await client.query("delete from lending.installments");
  await client.query("delete from lending.loans");
  await client.query("delete from people.persons");
  await client.query("delete from treasury.accounts");
  await client.query(
    "insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')",
    [PERSON],
  );
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)", [ACCOUNT]);
  for (const [id, number] of [
    [DRAFT_A, "2026-0001"],
    [DRAFT_B, "2026-0002"],
  ] as const) {
    await client.query(
      `insert into lending.loans
         (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
          frequency_unit, frequency_interval, first_due_date, contracted_at, late_fee_bps, late_interest_monthly_bps,
          grace_period_days, rounding_step_cents)
       values ($1, $2, $3, 'INSTALLMENT', 'DRAFT', 500000, 633, 5, 'MONTH', 1, '2026-12-20', '2026-11-20', 250, 120, 0, 500)`,
      [id, number, PERSON],
    );
  }
});

type DetailBody = { version: number; status: string; code?: string };

async function detail(id: string): Promise<DetailBody> {
  const res = await admin.get(`/api/v1/loans/${id}`);
  expect(res.status).toBe(200);
  expect(loanDetailResponse.safeParse(res.body).success).toBe(true);
  return res.body as DetailBody;
}

const edit = (id: string, version: number) =>
  admin.patch(`/api/v1/loans/${id}`).set("If-Match", String(version)).send({ gracePeriodDays: 5 });
const activate = (id: string, version: number) =>
  admin
    .post(`/api/v1/loans/${id}/activate`)
    .set("If-Match", String(version))
    .send({ disbursedAt: "2026-11-20", accountId: ACCOUNT });
const cancel = (id: string, version: number) =>
  admin.post(`/api/v1/loans/${id}/cancel`).set("If-Match", String(version)).send();
const writeOff = (id: string, version: number) =>
  admin.post(`/api/v1/loans/${id}/write-off`).set("If-Match", String(version)).send({ reason: "Cliente sumiu" });

describe("GET /api/v1/loans/{id}: version (E10-F11)", () => {
  it("C2 (A2): the detail of a new contract carries the stored version", async () => {
    expect((await detail(DRAFT_A)).version).toBe(1);
    await client.query("update lending.loans set version = 7 where id = $1", [DRAFT_A]);
    expect((await detail(DRAFT_A)).version).toBe(7);
  });

  it("C3 (A3): after a PATCH the detail version rises and activate with it answers 200", async () => {
    expect((await edit(DRAFT_A, 1)).status).toBe(200);
    const after = await detail(DRAFT_A);
    expect(after.version).toBe(2);
    expect((await activate(DRAFT_A, after.version)).status).toBe(200);
    expect((await detail(DRAFT_A)).status).toBe("ACTIVE");
  });

  it("C3 (A4): activate with the version of before the edit answers 409 VERSION_CONFLICT, writing nothing", async () => {
    const stale = (await detail(DRAFT_A)).version;
    await edit(DRAFT_A, stale);
    const res = await activate(DRAFT_A, stale);
    expect(res.status).toBe(409);
    expect((res.body as DetailBody).code).toBe("VERSION_CONFLICT");
    expect((await detail(DRAFT_A)).status).toBe("DRAFT");
  });

  it("C3 (A4): cancel with the version of before the edit answers 409 VERSION_CONFLICT; with the detail version, 200", async () => {
    const stale = (await detail(DRAFT_B)).version;
    await edit(DRAFT_B, stale);
    const res = await cancel(DRAFT_B, stale);
    expect(res.status).toBe(409);
    expect((res.body as DetailBody).code).toBe("VERSION_CONFLICT");
    expect((await detail(DRAFT_B)).status).toBe("DRAFT");
    expect((await cancel(DRAFT_B, (await detail(DRAFT_B)).version)).status).toBe(200);
  });

  it("C3 (A4): write-off with the version of before the activation answers 409 VERSION_CONFLICT; with the detail version, 200", async () => {
    const draft = (await detail(DRAFT_A)).version;
    expect((await activate(DRAFT_A, draft)).status).toBe(200);
    const res = await writeOff(DRAFT_A, draft);
    expect(res.status).toBe(409);
    expect((res.body as DetailBody).code).toBe("VERSION_CONFLICT");
    expect((await detail(DRAFT_A)).status).toBe("ACTIVE");
    const ok = await writeOff(DRAFT_A, (await detail(DRAFT_A)).version);
    expect(ok.status).toBe(200);
    expect((await detail(DRAFT_A)).status).toBe("WRITTEN_OFF");
  });
});
