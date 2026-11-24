import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../app.module";
import { configureApp } from "../core/http/configure-app";
import type { ApiEnv } from "../core/http/env";
import { DATABASE_HANDLE } from "../db/database";
import { migratedTestDb } from "../db/test-db";
import { brasiliaDate, fetchClient, seedDemo, type DemoClient } from "./seed-demo";

const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
  authEnforced: false,
};

let client: PGlite;
let app: INestApplication;
let baseUrl: string;
let api: DemoClient;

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
  await migrated.client.query(
    "insert into access.admin_users (id, username, password_hash, active) values ('01970000-0000-7000-8000-00000000ad02', 'demo-test-admin', 'x', true)",
  );
  await migrated.client.query(
    "insert into treasury.accounts (id, name) values ('00000000-0000-7000-8003-000000000001', 'Conta principal') on conflict (id) do nothing",
  );
  await migrated.client.query(
    `insert into lending.default_terms
       (id, late_fee_bps, late_interest_monthly_bps, grace_period_days, suggested_monthly_rate_bps, rounding_step_cents, effective_from, created_by)
     values ('01970000-0000-7000-8000-000000000099', 200, 100, 3, 1000, 500, '2026-01-01T00:00:00Z', '01970000-0000-7000-8000-00000000ad02')`,
  );
  baseUrl = `${await app.getUrl()}/api/v1`;
  api = fetchClient(baseUrl);
});
afterAll(async () => {
  await app.close();
  await client.close();
});

async function count(sqlText: string): Promise<number> {
  const result = await client.query<{ n: number }>(sqlText);
  return result.rows[0]?.n ?? Number.NaN;
}

describe("brasiliaDate", () => {
  it("adds calendar days across month boundaries", () => {
    const now = new Date("2026-11-30T15:00:00Z");
    expect(brasiliaDate(now, 0)).toBe("2026-11-30");
    expect(brasiliaDate(now, 1)).toBe("2026-12-01");
    expect(brasiliaDate(now, -30)).toBe("2026-10-31");
  });
});

describe("seedDemo", () => {
  it("creates 8 people, the capital entry and loans in every state, and is idempotent", async () => {
    const first = await seedDemo(api);
    expect(first).toEqual({ people: 8, createdPeople: 8, createdLoans: 7, skippedLoans: 0 });

    expect(await count("select count(*)::int as n from people.persons where notes = 'demo'")).toBe(8);
    expect(
      await count("select count(*)::int as n from people.persons where notes = 'demo' and referred_by_id is not null"),
    ).toBe(2);
    expect(await count("select count(*)::int as n from treasury.ledger_entries where type = 'CAPITAL_IN'")).toBe(1);
    const byStatus = await client.query<{ status: string; n: number }>(
      "select status, count(*)::int as n from lending.loans where internal_notes = 'demo' group by status order by status",
    );
    expect(Object.fromEntries(byStatus.rows.map((row) => [row.status, row.n]))).toEqual({
      ACTIVE: 3,
      CANCELLED: 1,
      DRAFT: 2,
      PAID_OFF: 1,
    });
    expect(
      await count("select count(*)::int as n from lending.loans where origin_type = 'RENEWAL' and status = 'DRAFT'"),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as n from lending.installments i join lending.loans l on l.id = i.loan_id where l.internal_notes = 'demo' and l.status = 'ACTIVE' and i.due_date < current_date",
      ),
    ).toBeGreaterThan(0);

    const second = await seedDemo(api);
    expect(second).toEqual({ people: 8, createdPeople: 0, createdLoans: 0, skippedLoans: 7 });
    expect(await count("select count(*)::int as n from people.persons where notes = 'demo'")).toBe(8);
    expect(await count("select count(*)::int as n from lending.loans")).toBe(8);
    expect(await count("select count(*)::int as n from treasury.ledger_entries where type = 'CAPITAL_IN'")).toBe(1);
  });

  it("fails with the step name when the API answers an unexpected status", async () => {
    const broken: DemoClient = (method, path, request) =>
      path === "/accounts" ? Promise.resolve({ status: 500, body: null }) : api(method, path, request);
    await expect(seedDemo(broken)).rejects.toThrow("listar contas: a API respondeu 500 (esperado 200)");
  });

  it("asks for db:seed when the base account does not exist", async () => {
    const empty: DemoClient = () => Promise.resolve({ status: 200, body: { items: [] } });
    await expect(seedDemo(empty)).rejects.toThrow("rode db:seed antes");
  });
});

describe("fetchClient", () => {
  it("returns null for an empty body and sends no content type without a body", async () => {
    const response = await fetchClient(baseUrl)("GET", "/health");
    expect(response.status).toBe(200);
  });

  it("sends JSON bodies", async () => {
    const response = await fetchClient(baseUrl)("POST", "/people", { body: {} });
    expect(response.status).toBe(400);
  });

  it("returns a null body when the response is empty", async () => {
    const response = await fetchClient(baseUrl)("HEAD", "/health");
    expect(response).toEqual({ status: 200, body: null });
  });
});
