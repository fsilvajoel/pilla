import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

// Contrato pelo valor da parcela: R$ 3.000,00 em 4 × R$ 1.000,00 (total 4.000,00, juros 1.000,00, ~8,33% a.m.).
// O 1º vencimento é passado (cadastro retroativo): vale desde que o desembolso informado na ativação seja anterior.
const PERSON_ID = "01970000-0000-7000-8000-000000000001";
const ACCOUNT_ID = "01970000-0000-7000-8000-0000000000b1";

const env: ApiEnv = { host: "127.0.0.1", port: 3000, databaseUrl: "postgres://u:p@127.0.0.1:1/pilla" };

const byInstallment = {
  personId: PERSON_ID,
  type: "INSTALLMENT",
  principalCents: 300000,
  installmentAmountCents: 100000,
  installmentCount: 4,
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2026-09-10",
  lateFeeBps: 500,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 5,
};

type LoanBody = {
  id: string;
  version: number;
  monthlyInterestRateBps: number;
  errors?: { field: string }[];
};
type InstallmentBody = { totalCents: number; paidCents: number; lateChargesCents: number; status: string };
type DetailBody = {
  monthlyInterestRateBps: number;
  installmentAmountCents: number | null;
  totalCents: number;
  interestCents: number;
  paidCents: number;
  outstandingCents: number;
  installments: InstallmentBody[];
};
type DbInstallment = { number: number; principal_cents: number; interest_cents: number; total_cents: number };

let client: PGlite;
let admin: AdminAgent;
let app: INestApplication;
let baseUrl: string;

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
  admin = await loginAsAdmin(baseUrl, client);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  await client.query("delete from core.audit_log");
  await client.query("delete from core.outbox");
  await client.query("delete from lending.installments");
  await client.query("delete from lending.loans");
  await client.query("delete from lending.loan_number_sequences");
  await client.query("delete from lending.default_terms");
  await client.query("delete from treasury.accounts");
  await client.query("delete from people.persons");
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')`,
    [PERSON_ID],
  );
  await client.query(`insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)`, [ACCOUNT_ID]);
  await client.query(
    `insert into lending.default_terms
       (id, late_fee_bps, late_interest_monthly_bps, grace_period_days, suggested_monthly_rate_bps, rounding_step_cents, effective_from, created_by)
     values ('01970000-0000-7000-8000-0000000000d1', 200, 100, 0, 1000, 500, '2026-01-01T00:00:00Z', '01970000-0000-7000-8000-000000000009')`,
  );
});

async function createLoan(body: object = byInstallment): Promise<LoanBody> {
  const res = await admin.post("/api/v1/loans").send(body);
  expect(res.status).toBe(201);
  return res.body as LoanBody;
}

async function activate(loan: LoanBody, disbursedAt = "2026-08-10"): Promise<LoanBody> {
  const res = await admin
    .post(`/api/v1/loans/${loan.id}/activate`)
    .set("If-Match", String(loan.version))
    .send({ disbursedAt, accountId: ACCOUNT_ID });
  expect(res.status).toBe(200);
  return res.body as LoanBody;
}

async function dbInstallments(id: string): Promise<DbInstallment[]> {
  const result = await client.query<DbInstallment>(
    `select number, principal_cents::int as principal_cents, interest_cents::int as interest_cents,
            total_cents::int as total_cents
     from lending.installments where loan_id = $1 order by number`,
    [id],
  );
  return result.rows;
}

async function detail(id: string): Promise<DetailBody> {
  const res = await admin.get(`/api/v1/loans/${id}`);
  expect(res.status).toBe(200);
  return res.body as DetailBody;
}

describe("contract by installment amount (POST /loans)", () => {
  it("stores the amount and the calculated rate (833 bps = 8,33% a.m.)", async () => {
    const loan = await createLoan();
    expect(loan.monthlyInterestRateBps).toBe(833);
    const row = await client.query<{ installment_amount_cents: number }>(
      "select installment_amount_cents::int as installment_amount_cents from lending.loans where id = $1",
      [loan.id],
    );
    expect(row.rows[0]?.installment_amount_cents).toBe(100000);
  });

  it("a contract by rate keeps no installment amount", async () => {
    const rest: Record<string, unknown> = { ...byInstallment };
    delete rest["installmentAmountCents"];
    const loan = await createLoan({ ...rest, monthlyInterestRateBps: 1000 });
    expect(loan.monthlyInterestRateBps).toBe(1000);
    expect((await detail(loan.id)).installmentAmountCents).toBeNull();
  });

  it("refuses rate and amount together, and neither", async () => {
    const both = await admin.post("/api/v1/loans").send({ ...byInstallment, monthlyInterestRateBps: 1000 });
    expect(both.status).toBe(400);
    const neither: Record<string, unknown> = { ...byInstallment };
    delete neither["installmentAmountCents"];
    expect((await admin.post("/api/v1/loans").send(neither)).status).toBe(400);
  });

  it("refuses installments that do not cover the principal, saying which field", async () => {
    const res = await admin.post("/api/v1/loans").send({ ...byInstallment, installmentAmountCents: 70000 });
    expect(res.status).toBe(400);
    expect((res.body as LoanBody).errors?.map((e) => e.field)).toEqual(["installmentAmountCents"]);
  });
});

describe("activation of a contract by installment amount (retroactive)", () => {
  it("generates 4 x 1.000,00 with total 4.000,00 and interest 1.000,00, no step rounding", async () => {
    const active = await activate(await createLoan());
    const rows = await dbInstallments(active.id);
    expect(rows.map((r) => r.total_cents)).toEqual([100000, 100000, 100000, 100000]);
    expect(rows.reduce((sum, r) => sum + r.interest_cents, 0)).toBe(100000);
    expect(rows.reduce((sum, r) => sum + r.principal_cents, 0)).toBe(300000);
    const view = await detail(active.id);
    expect(view.totalCents).toBe(400000);
    expect(view.interestCents).toBe(100000);
    expect(view.installmentAmountCents).toBe(100000);
  });

  it("keeps an amount that is not a multiple of the rounding step (R$ 5,00)", async () => {
    const active = await activate(await createLoan({ ...byInstallment, installmentAmountCents: 101233 }));
    expect((await dbInstallments(active.id)).map((r) => r.total_cents)).toEqual(Array(4).fill(101233));
  });

  it("with the four real payments the contract is settled with no late charges", async () => {
    const active = await activate(await createLoan());
    for (const paidAt of ["2026-09-10", "2026-10-09", "2026-11-10", "2026-12-04"]) {
      const created = await admin
        .post("/api/v1/payments")
        .send({ loanId: active.id, accountId: ACCOUNT_ID, paidAt, amountCents: 100000, method: "CASH" });
      expect(created.status).toBe(201);
      const payment = created.body as { id: string; version: number };
      const confirmed = await admin
        .post(`/api/v1/payments/${payment.id}/confirm`)
        .set("If-Match", String(payment.version))
        .send({});
      expect(confirmed.status).toBe(200);
    }
    const view = await detail(active.id);
    expect(view.installments.map((i) => i.status)).toEqual(["PAID", "PAID", "PAID", "PAID"]);
    expect(view.installments.map((i) => i.lateChargesCents)).toEqual([0, 0, 0, 0]);
    expect(view.paidCents).toBe(400000);
    expect(view.outstandingCents).toBe(0);
  });
});

describe("editing a contract by installment amount", () => {
  it("PATCH with a new amount recalculates the rate; with a new rate it drops the amount", async () => {
    const loan = await createLoan();
    const byAmount = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ installmentAmountCents: 110000 });
    expect(byAmount.status).toBe(200);
    expect((byAmount.body as LoanBody).monthlyInterestRateBps).toBe(1167);
    const byRate = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", "2")
      .send({ monthlyInterestRateBps: 1000 });
    expect(byRate.status).toBe(200);
    expect((await detail(loan.id)).installmentAmountCents).toBeNull();
  });

  it("PATCH that changes the principal keeps the amount and recalculates the rate", async () => {
    const loan = await createLoan();
    const res = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ principalCents: 320000 });
    expect(res.status).toBe(200);
    expect((await detail(loan.id)).installmentAmountCents).toBe(100000);
    expect((res.body as LoanBody).monthlyInterestRateBps).toBe(625);
  });

  it("PATCH that makes the installments not cover the principal is refused", async () => {
    const loan = await createLoan();
    const res = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ principalCents: 500000 });
    expect(res.status).toBe(400);
    expect((res.body as LoanBody).errors?.map((e) => e.field)).toEqual(["installmentAmountCents"]);
  });

  it("amend of an active contract regenerates the schedule from the new amount", async () => {
    const active = await activate(await createLoan());
    const res = await admin
      .post(`/api/v1/loans/${active.id}/amend`)
      .set("If-Match", String(active.version))
      .send({ installmentAmountCents: 105000 });
    expect(res.status).toBe(200);
    expect((await dbInstallments(active.id)).map((r) => r.total_cents)).toEqual(Array(4).fill(105000));
  });
});
