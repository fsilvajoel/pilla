import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { isoDate } from "@pilla/finance";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { DATABASE_HANDLE, type Database } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import * as openEndedView from "../application/open-ended-view";
import { OpenEndedInstallmentsPoller } from "../infra/open-ended-poller";
import { ensureOpenEndedInstallments } from "../public/ensure-open-ended";

const PERSON_ID = "01970000-0000-7000-8000-000000000001";
const ACCOUNT_ID = "01970000-0000-7000-8000-0000000000b1";

const env: ApiEnv = { host: "127.0.0.1", port: 3000, databaseUrl: "postgres://u:p@127.0.0.1:1/pilla" };

// R$ 5.000,00 a 10% a.m., parcela fixa R$ 600,00, passo R$ 5,00: juros do 1º mês R$ 500,00, amortização R$ 100,00.
const loanBody = {
  personId: PERSON_ID,
  type: "INTEREST_ONLY",
  principalCents: 500000,
  monthlyInterestRateBps: 1000,
  fixedInstallmentCents: 60000,
  interestBase: "CURRENT_BALANCE",
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2026-12-14",
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 0,
};

type Body = Record<string, unknown> & { id: string; version: number; code?: string };
type OpenEndedBody = {
  unscheduledPrincipalCents: number;
  baseDebtCents: number;
  nextDueDate: string | null;
  nextInterestCents: number;
  nextAmortizationCents: number;
  projectedPayoffDate: string | null;
  interestReceivedCents: number;
  prepayments: unknown[];
};

let client: PGlite;
let db: Database;
let admin: AdminAgent;
let app: INestApplication;

beforeAll(async () => {
  const migrated = await migratedTestDb();
  client = migrated.client;
  db = migrated.db;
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
  await client.query("delete from core.audit_log");
  await client.query("delete from core.outbox");
  await client.query("delete from payments.payment_allocations");
  await client.query("delete from payments.payments");
  await client.query("delete from lending.installments");
  await client.query("delete from lending.loans");
  await client.query("delete from treasury.accounts");
  await client.query("delete from people.persons");
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')`,
    [PERSON_ID],
  );
  await client.query(`insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)`, [ACCOUNT_ID]);
  const terms = await client.query("select 1 from lending.default_terms limit 1");
  if (terms.rows.length === 0) {
    await client.query(
      `insert into lending.default_terms (id, late_fee_bps, late_interest_monthly_bps, grace_period_days,
         suggested_monthly_rate_bps, rounding_step_cents, effective_from, created_by)
       values ('01970000-0000-7000-8000-0000000000d1', 200, 100, 0, 1000, 500, now(), $1)`,
      [PERSON_ID],
    );
  }
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-14T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function createLoan(overrides: Record<string, unknown> = {}): Promise<Body> {
  const res = await admin.post("/api/v1/loans").send({ ...loanBody, ...overrides });
  expect(res.status).toBe(201);
  return res.body as Body;
}

async function activeLoan(): Promise<Body> {
  const draft = await createLoan();
  const res = await admin
    .post(`/api/v1/loans/${draft.id}/activate`)
    .set("If-Match", String(draft.version))
    .send({ disbursedAt: "2026-11-14", accountId: ACCOUNT_ID });
  expect(res.status).toBe(200);
  return res.body as Body;
}

async function installments(
  id: string,
): Promise<{ number: number; due_date: string; principal_cents: number; interest_cents: number }[]> {
  const result = await client.query<{
    number: number;
    due_date: string;
    principal_cents: number;
    interest_cents: number;
  }>(
    `select number, to_char(due_date, 'YYYY-MM-DD') as due_date, principal_cents, interest_cents
     from lending.installments where loan_id = $1 order by number`,
    [id],
  );
  return result.rows;
}

describe("Juros mensais com reforço: contrato (RFC-006 T3)", () => {
  it("creates the draft with fixed installment and base, and no installment count", async () => {
    const draft = await createLoan();
    expect(draft).toMatchObject({ type: "INTEREST_ONLY", installmentCount: null, fixedInstallmentCents: 60000 });
    expect(draft["interestBase"]).toBe("CURRENT_BALANCE");
  });

  it("refuses a fixed installment below the first period interest (RN-C21)", async () => {
    const res = await admin.post("/api/v1/loans").send({ ...loanBody, fixedInstallmentCents: 40000 });
    expect(res.status).toBe(422);
    expect((res.body as Body).code).toBe("FIXED_INSTALLMENT_BELOW_INTEREST");
  });

  it("activation writes only installment 1 (RN-C24)", async () => {
    const loan = await activeLoan();
    expect(await installments(loan.id)).toEqual([
      { number: 1, due_date: "2026-12-14", principal_cents: 10000, interest_cents: 50000 },
    ]);
  });

  it("ensureOpenEndedInstallments via poller writes the next installment on its period start and is idempotent", async () => {
    const loan = await activeLoan();
    const poller = new OpenEndedInstallmentsPoller(db);
    expect(await poller.run(new Date("2026-12-13T15:00:00Z"))).toBe(0);
    expect(await poller.run(new Date("2026-12-14T15:00:00Z"))).toBe(1);
    expect(await poller.run(new Date("2026-12-14T16:00:00Z"))).toBe(0);
    expect(await installments(loan.id)).toEqual([
      { number: 1, due_date: "2026-12-14", principal_cents: 10000, interest_cents: 50000 },
      { number: 2, due_date: "2027-01-14", principal_cents: 11000, interest_cents: 49000 },
    ]);
  });

  it("ensureOpenEndedInstallments leaves alone an unknown loan and one that is not open-ended", async () => {
    const today = isoDate("2027-02-20");
    expect(await db.transaction((tx) => ensureOpenEndedInstallments(tx, PERSON_ID, today))).toBe(0);
    const draft = await createLoan();
    expect(await db.transaction((tx) => ensureOpenEndedInstallments(tx, draft.id, today))).toBe(0);
    expect(await installments(draft.id)).toEqual([]);
  });

  it("poller catches up several periods after downtime", async () => {
    const loan = await activeLoan();
    expect(await new OpenEndedInstallmentsPoller(db).run(new Date("2027-02-20T12:00:00Z"))).toBe(3);
    expect((await installments(loan.id)).map((row) => row.number)).toEqual([1, 2, 3, 4]);
  });

  it("detail shows the openEnded block and the whole principal as outstanding", async () => {
    const loan = await activeLoan();
    const res = await admin.get(`/api/v1/loans/${loan.id}`);
    const body = res.body as Body & { openEnded: OpenEndedBody; outstandingCents: number };
    expect(body).toMatchObject({
      installmentCount: null,
      fixedInstallmentCents: 60000,
      interestBase: "CURRENT_BALANCE",
    });
    expect(body.outstandingCents).toBe(550000);
    expect(body.openEnded).toMatchObject({
      unscheduledPrincipalCents: 490000,
      baseDebtCents: 500000,
      nextDueDate: "2026-12-14",
      nextInterestCents: 50000,
      nextAmortizationCents: 10000,
      interestReceivedCents: 0,
      prepayments: [],
    });
  });

  it("payoff quote includes the unscheduled principal (RN-C26)", async () => {
    const loan = await activeLoan();
    const res = await admin.get(`/api/v1/loans/${loan.id}/payoff-quote?date=2026-11-14`);
    expect(res.body).toMatchObject({
      amountCents: 550000,
      principalCents: 500000,
      interestCents: 50000,
    });
  });

  it("prepayment quote simulates before and after with shortcuts", async () => {
    const loan = await activeLoan();
    const res = await admin.get(`/api/v1/loans/${loan.id}/prepayment-quote?amountCents=100000&date=2026-11-20`);
    expect(res.status).toBe(200);
    const body = res.body as {
      toInstallmentsCents: number;
      prepaymentPrincipalCents: number;
      shortcuts: { halfCents: number; payoffCents: number };
      before: { unscheduledPrincipalCents: number };
      after: { unscheduledPrincipalCents: number };
    };
    expect(body.toInstallmentsCents).toBe(0);
    expect(body.prepaymentPrincipalCents).toBe(100000);
    expect(body.before.unscheduledPrincipalCents).toBe(490000);
    expect(body.after.unscheduledPrincipalCents).toBe(390000);
    expect(body.shortcuts.payoffCents).toBe(550000);
  });

  it("prepayment quote rejects non open-ended, inactive, early date and amount above payoff", async () => {
    const draft = await createLoan({
      type: "INSTALLMENT",
      installmentCount: 6,
      fixedInstallmentCents: undefined,
      interestBase: undefined,
    });
    await admin
      .post(`/api/v1/loans/${draft.id}/activate`)
      .set("If-Match", String(draft.version))
      .send({ disbursedAt: "2026-11-14", accountId: ACCOUNT_ID });
    const notAllowed = await admin.get(`/api/v1/loans/${draft.id}/prepayment-quote?amountCents=100`);
    expect((notAllowed.body as Body).code).toBe("PREPAYMENT_NOT_ALLOWED");
    const loan = await activeLoan();
    expect((await admin.get(`/api/v1/loans/${loan.id}/prepayment-quote?amountCents=100&date=2026-11-01`)).status).toBe(
      400,
    );
    const above = await admin.get(`/api/v1/loans/${loan.id}/prepayment-quote?amountCents=9999999`);
    expect(above.status).toBe(422);
    expect((above.body as Body).code).toBe("PAYMENT_EXCEEDS_BALANCE");
  });

  it("prepayment quote defaults to today and 422s for a draft", async () => {
    const draft = await createLoan();
    const notActive = await admin.get(`/api/v1/loans/${draft.id}/prepayment-quote?amountCents=100`);
    expect((notActive.body as Body).code).toBe("LOAN_NOT_ACTIVE");
    const loan = await activeLoan();
    expect((await admin.get(`/api/v1/loans/${loan.id}/prepayment-quote?amountCents=100`)).status).toBe(200);
  });

  it("an unexpected failure of the prepayment quote is not disguised as a business error", async () => {
    const loan = await activeLoan();
    const spy = vi.spyOn(openEndedView, "prepaymentQuoteOf").mockImplementation(() => {
      throw new Error("boom");
    });
    const res = await admin.get(`/api/v1/loans/${loan.id}/prepayment-quote?amountCents=100`);
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect((res.body as Body).code).toBe("INTERNAL_ERROR");
  });

  it("activation with the disbursement still ahead writes no installment yet", async () => {
    const draft = await createLoan();
    const res = await admin
      .post(`/api/v1/loans/${draft.id}/activate`)
      .set("If-Match", String(draft.version))
      .send({ disbursedAt: "2026-11-20", accountId: ACCOUNT_ID });
    expect(res.status).toBe(200);
    expect(await installments(draft.id)).toEqual([]);
    const portfolio = await admin.get("/api/v1/dashboard/portfolio");
    expect((portfolio.body as { openEnded: { loanCount: number } }).openEnded.loanCount).toBe(1);
  });

  it("turning a draft into INTEREST_ONLY needs the interest base", async () => {
    const draft = await createLoan({
      type: "INSTALLMENT",
      installmentCount: 6,
      fixedInstallmentCents: undefined,
      interestBase: undefined,
    });
    const res = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(draft.version))
      .send({ type: "INTEREST_ONLY", fixedInstallmentCents: 60000 });
    expect((res.body as Body).code).toBe("VALIDATION_FAILED");
    expect(JSON.stringify(res.body)).toContain("interestBase");
  });

  it("INTEREST_ONLY refuses the installment-amount mode and needs the rate", async () => {
    const byAmount = await admin.post("/api/v1/loans").send({ ...loanBody, installmentAmountCents: 60000 });
    expect(byAmount.status).toBe(400);
    const noRate = await admin
      .post("/api/v1/loans")
      .send({ ...loanBody, monthlyInterestRateBps: undefined, installmentAmountCents: 60000 });
    expect(noRate.status).toBe(400);
  });

  it("refuses to renew a monthly-interest loan (RN-C27)", async () => {
    const loan = await activeLoan();
    const res = await admin.post(`/api/v1/loans/${loan.id}/renew`).send({ firstDueDate: "2027-01-14" });
    expect(res.status).toBe(422);
    expect((res.body as Body).code).toBe("RENEWAL_NOT_ALLOWED_FOR_TYPE");
  });

  it("renegotiation keeps the type, inherits fixed and base, and carries the whole balance", async () => {
    const loan = await activeLoan();
    const res = await admin.post(`/api/v1/loans/${loan.id}/renegotiate`).send({ firstDueDate: "2027-01-14" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: "INTEREST_ONLY",
      installmentCount: null,
      principalCents: 550000,
      fixedInstallmentCents: 60000,
      interestBase: "CURRENT_BALANCE",
    });
  });

  it("renegotiation can change to INSTALLMENT, and to INTEREST_ONLY with new terms", async () => {
    const loan = await activeLoan();
    const installment = await admin
      .post(`/api/v1/loans/${loan.id}/renegotiate`)
      .send({ firstDueDate: "2027-01-14", type: "INSTALLMENT", installmentCount: 5 });
    expect(installment.body).toMatchObject({ type: "INSTALLMENT", installmentCount: 5 });
    const noCount = await admin
      .post(`/api/v1/loans/${loan.id}/renegotiate`)
      .send({ firstDueDate: "2027-01-14", type: "INSTALLMENT" });
    expect(noCount.status).toBe(400);
    const below = await admin.post(`/api/v1/loans/${loan.id}/renegotiate`).send({
      firstDueDate: "2027-01-14",
      type: "INTEREST_ONLY",
      fixedInstallmentCents: 100,
      interestBase: "BASE_DEBT",
    });
    expect((below.body as Body).code).toBe("FIXED_INSTALLMENT_BELOW_INTEREST");
  });

  it("renegotiation from an installment loan into INTEREST_ONLY needs fixed and base from the request", async () => {
    const installment = await createLoan({
      type: "INSTALLMENT",
      installmentCount: 6,
      fixedInstallmentCents: undefined,
      interestBase: undefined,
    });
    await admin
      .post(`/api/v1/loans/${installment.id}/activate`)
      .set("If-Match", String(installment.version))
      .send({ disbursedAt: "2026-11-14", accountId: ACCOUNT_ID });
    const res = await admin
      .post(`/api/v1/loans/${installment.id}/renegotiate`)
      .send({ firstDueDate: "2027-01-14", type: "INTEREST_ONLY" });
    expect(res.status).toBe(400);
    const ok = await admin.post(`/api/v1/loans/${installment.id}/renegotiate`).send({
      firstDueDate: "2027-01-14",
      type: "INTEREST_ONLY",
      fixedInstallmentCents: 90000,
      interestBase: "BASE_DEBT",
    });
    expect(ok.body).toMatchObject({ type: "INTEREST_ONLY", installmentCount: null, interestBase: "BASE_DEBT" });
  });

  it("amend of an unpaid open-ended loan is allowed and rewrites installment 1 (ADR-0022)", async () => {
    const loan = await activeLoan();
    const res = await admin
      .post(`/api/v1/loans/${loan.id}/amend`)
      .set("If-Match", String(loan.version))
      .send({ fixedInstallmentCents: 70000 });
    expect(res.status).toBe(200);
    expect(await installments(loan.id)).toEqual([
      { number: 1, due_date: "2026-12-14", principal_cents: 20000, interest_cents: 50000 },
    ]);
  });

  it("update validates merged conditions: type switch, base, fixed, count", async () => {
    const draft = await createLoan();
    const toInstallment = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(draft.version))
      .send({ type: "INSTALLMENT", installmentCount: 4 });
    expect(toInstallment.body).toMatchObject({ type: "INSTALLMENT", installmentCount: 4 });
    const body = toInstallment.body as Body;
    expect(body["fixedInstallmentCents"]).toBeUndefined();
    const needsFixed = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(body.version))
      .send({ type: "INTEREST_ONLY" });
    expect(needsFixed.status).toBe(400);
    const withFixed = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(body.version))
      .send({ type: "INTEREST_ONLY", fixedInstallmentCents: 80000, interestBase: "BASE_DEBT" });
    expect(withFixed.body).toMatchObject({ type: "INTEREST_ONLY", installmentCount: null, interestBase: "BASE_DEBT" });
    const w = withFixed.body as Body;
    const noBase = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(w.version))
      .send({ installmentCount: 3 });
    expect(noBase.status).toBe(400);
    const stray = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(w.version))
      .send({ type: "INSTALLMENT", installmentCount: 2, interestBase: "BASE_DEBT" });
    expect(stray.status).toBe(400);
    const stray2 = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(w.version))
      .send({ type: "INSTALLMENT", installmentCount: 2, fixedInstallmentCents: 1000 });
    expect(stray2.status).toBe(400);
    const nullCount = await admin
      .patch(`/api/v1/loans/${draft.id}`)
      .set("If-Match", String(w.version))
      .send({ type: "INSTALLMENT" });
    expect(nullCount.status).toBe(400);
  });

  it("list and write-off account for the unscheduled principal", async () => {
    const loan = await activeLoan();
    const list = await admin.get("/api/v1/loans");
    expect((list.body as { items: { outstandingCents: number }[] }).items[0]?.outstandingCents).toBe(550000);
    const written = await admin
      .post(`/api/v1/loans/${loan.id}/write-off`)
      .set("If-Match", String(loan.version))
      .send({ reason: "sem contato" });
    expect(written.status).toBe(200);
    const events = await client.query<{ payload: { outstandingPrincipalCents: number } }>(
      "select payload from core.outbox where event_type = 'LoanWrittenOff'",
    );
    expect(events.rows[0]?.payload.outstandingPrincipalCents).toBe(500000);
  });

  it("dashboard portfolio brings the openEnded block", async () => {
    await activeLoan();
    const res = await admin.get("/api/v1/dashboard/portfolio");
    expect((res.body as { openEnded: unknown }).openEnded).toMatchObject({
      loanCount: 1,
      recurringInterestCents: 50000,
      prepaymentsThisMonth: { count: 0, amountCents: 0 },
      interestOnlyWithoutPrepayment: [],
    });
  });

  it("dashboard lists open-ended loans without a prepayment for 6 months or more", async () => {
    const draft = await createLoan();
    await admin
      .post(`/api/v1/loans/${draft.id}/activate`)
      .set("If-Match", String(draft.version))
      .send({ disbursedAt: "2026-04-10", accountId: ACCOUNT_ID });
    const res = await admin.get("/api/v1/dashboard/portfolio");
    const block = (
      res.body as { openEnded: { interestOnlyWithoutPrepayment: { monthsSinceLastPrepayment: number }[] } }
    ).openEnded;
    expect(block.interestOnlyWithoutPrepayment[0]?.monthsSinceLastPrepayment).toBe(7);
  });
});
