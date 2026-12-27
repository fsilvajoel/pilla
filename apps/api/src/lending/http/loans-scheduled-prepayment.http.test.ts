import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

// RFC-009 / PRD-005, caso do Joel: R$ 10.000,00 em 6 parcelas fixas de R$ 2.000,00, com reforço de R$ 1.330,00 nos
// meses 2, 4 e 6 (a cada 2 meses). Total R$ 15.990,00, juros R$ 5.990,00, taxa equivalente 998 bps (9,98% a.m. simples).
const PERSON_ID = "01970000-0000-7000-8000-000000000001";
const ACCOUNT_ID = "01970000-0000-7000-8000-0000000000b1";

const env: ApiEnv = { host: "127.0.0.1", port: 3000, databaseUrl: "postgres://u:p@127.0.0.1:1/pilla" };

const DUE_DATES = ["2026-12-20", "2027-01-20", "2027-02-20", "2027-03-20", "2027-04-20", "2027-05-20"];
const TOTALS = [200000, 333000, 200000, 333000, 200000, 333000];
const PRINCIPALS = [166666, 166666, 166666, 166666, 166666, 166670];
const INTERESTS = [33334, 166334, 33334, 166334, 33334, 166330];

const terms = {
  principalCents: 1000000,
  installmentCount: 6,
  fixedInstallmentCents: 200000,
  scheduledPrepaymentCents: 133000,
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2026-12-20",
};
const baseTerms = { type: "INSTALLMENT_SCHEDULED_PREPAYMENT", ...terms };
const simulateBody = { ...baseTerms, prepaymentEveryPeriods: 2 };
const creationFields = {
  personId: PERSON_ID,
  lateFeeBps: 500,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 5,
};
// Mesmo contrato com vencimentos já passados (20/06 a 20/11/2026): pagamento não pode ter data futura.
const createBody = { ...simulateBody, ...creationFields };
const createPastBody = { ...createBody, firstDueDate: "2026-06-20" };

type Line = {
  number: number;
  dueDate: string;
  fixedCents: number;
  prepaymentCents: number;
  totalCents: number;
  principalCents: number;
  interestCents: number;
};
type SimulationBody = {
  interestCents: number;
  totalCents: number;
  installmentAmountCents: number;
  periodRateBps: number;
  schedule: { number: number; dueDate: string; totalCents: number }[];
  openEnded: null;
  scheduledPrepayment: { lines: Line[]; interestTotalCents: number; equivalentRateBps: number; totalCents: number };
  errors?: { field: string }[];
};
type LoanBody = {
  id: string;
  version: number;
  monthlyInterestRateBps: number;
  equivalentRateBps?: number;
  referenceRateBps?: number;
  code?: string;
  errors?: { field: string }[];
};
type DetailBody = {
  status: string;
  totalCents: number;
  interestCents: number;
  outstandingCents: number;
  equivalentRateBps: number | null;
  referenceRateBps: number | null;
  prepaymentEveryPeriods: number | null;
  prepaymentPositions: number[] | null;
  scheduledPrepaymentCents: number | null;
  installments: {
    number: number;
    totalCents: number;
    paidCents: number;
    status: string;
    lateChargesPaidCents: number;
    scheduledPrepaymentCents: number | null;
  }[];
};
type DbInstallment = {
  number: number;
  due_date: string;
  principal_cents: number;
  interest_cents: number;
  total_cents: number;
  scheduled_prepayment_cents: number | null;
};

let client: PGlite;
let admin: AdminAgent;
let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  // Relógio fixo: a 1ª parcela vence em 20/12/2026 e o teste não pode virar "vencida" quando o calendário passar disso.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T15:00:00Z"));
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
  vi.useRealTimers();
});
beforeEach(async () => {
  for (const table of [
    "payments.payment_allocations",
    "payments.payments",
    "core.audit_log",
    "core.outbox",
    "lending.installments",
    "lending.loans",
    "lending.loan_number_sequences",
    "lending.default_terms",
    "treasury.accounts",
    "people.persons",
  ]) {
    await client.query(`delete from ${table}`);
  }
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

async function createLoan(body: object = createBody): Promise<LoanBody> {
  const res = await admin.post("/api/v1/loans").send(body);
  expect(res.status).toBe(201);
  return res.body as LoanBody;
}

async function activate(loan: LoanBody, disbursedAt = "2026-11-20"): Promise<LoanBody> {
  const res = await admin
    .post(`/api/v1/loans/${loan.id}/activate`)
    .set("If-Match", String(loan.version))
    .send({ disbursedAt, accountId: ACCOUNT_ID });
  expect(res.status).toBe(200);
  return res.body as LoanBody;
}

async function pay(loanId: string, paidAt: string, amountCents: number): Promise<void> {
  const created = await admin
    .post("/api/v1/payments")
    .send({ loanId, accountId: ACCOUNT_ID, paidAt, amountCents, method: "CASH" });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const payment = created.body as { id: string; version: number };
  const confirmed = await admin
    .post(`/api/v1/payments/${payment.id}/confirm`)
    .set("If-Match", String(payment.version))
    .send({});
  expect(confirmed.status).toBe(200);
}

async function detail(id: string): Promise<DetailBody> {
  const res = await admin.get(`/api/v1/loans/${id}`);
  expect(res.status).toBe(200);
  return res.body as DetailBody;
}

async function dbInstallments(id: string): Promise<DbInstallment[]> {
  const result = await client.query<DbInstallment>(
    `select number, to_char(due_date, 'YYYY-MM-DD') as due_date, principal_cents::int as principal_cents,
            interest_cents::int as interest_cents, total_cents::int as total_cents,
            scheduled_prepayment_cents::int as scheduled_prepayment_cents
     from lending.installments where loan_id = $1 order by number`,
    [id],
  );
  return result.rows;
}

describe("POST /loans/simulate (T-API-01, CA-CP-01)", () => {
  it("returns the 6 lines, the equivalent rate and the totals of the Joel case, without writing anything", async () => {
    const res = await admin.post("/api/v1/loans/simulate").send(simulateBody);
    expect(res.status).toBe(200);
    const body = res.body as SimulationBody;
    const block = body.scheduledPrepayment;
    expect(block.lines.map((l) => l.dueDate)).toEqual(DUE_DATES);
    expect(block.lines.map((l) => l.totalCents)).toEqual(TOTALS);
    expect(block.lines.map((l) => l.fixedCents)).toEqual(Array(6).fill(200000));
    expect(block.lines.map((l) => l.prepaymentCents)).toEqual([0, 133000, 0, 133000, 0, 133000]);
    expect(block.lines.map((l) => l.principalCents)).toEqual(PRINCIPALS);
    expect(block.lines.map((l) => l.interestCents)).toEqual(INTERESTS);
    expect(block.totalCents).toBe(1599000);
    expect(block.interestTotalCents).toBe(599000);
    expect(block.equivalentRateBps).toBe(998);
    // campos antigos preenchidos (premissa P4 da RFC-009)
    expect(body.totalCents).toBe(1599000);
    expect(body.interestCents).toBe(599000);
    expect(body.installmentAmountCents).toBe(200000);
    expect(body.periodRateBps).toBe(998);
    expect(body.schedule.map((l) => l.totalCents)).toEqual(TOTALS);
    expect(body.openEnded).toBeNull();
    const rows = await client.query("select 1 from lending.loans");
    expect(rows.rows).toHaveLength(0);
  });

  it("gives the same schedule by explicit positions as by periodicity", async () => {
    const res = await admin.post("/api/v1/loans/simulate").send({ ...baseTerms, prepaymentPositions: [2, 4, 6] });
    expect(res.status).toBe(200);
    expect((res.body as SimulationBody).scheduledPrepayment.lines.map((l) => l.totalCents)).toEqual(TOTALS);
  });

  it("does not depend on today: a first due date in the past still simulates", async () => {
    const res = await admin.post("/api/v1/loans/simulate").send({ ...simulateBody, firstDueDate: "2020-01-20" });
    expect(res.status).toBe(200);
  });

  it.each([
    { name: "a position above the count", change: { prepaymentEveryPeriods: undefined, prepaymentPositions: [7] } },
    { name: "a repeated position", change: { prepaymentEveryPeriods: undefined, prepaymentPositions: [2, 2] } },
    { name: "both periodicity and positions", change: { prepaymentPositions: [2] } },
    {
      name: "a total that does not pass the principal",
      change: { fixedInstallmentCents: 100000, prepaymentEveryPeriods: 6 },
    },
    { name: "a rate in the contract", change: { monthlyInterestRateBps: 1000 } },
    { name: "an interest base", change: { interestBase: "BASE_DEBT" } },
  ])("refuses $name", async ({ change }) => {
    const res = await admin.post("/api/v1/loans/simulate").send({ ...simulateBody, ...change });
    expect(res.status).toBe(400);
  });

  it("refuses a periodicity that never lands on an installment (every 7 of 6)", async () => {
    const res = await admin.post("/api/v1/loans/simulate").send({ ...simulateBody, prepaymentEveryPeriods: 7 });
    expect(res.status).toBe(400);
  });

  it("refuses a fixed installment that cannot cover the principal share (negative interest)", async () => {
    const res = await admin.post("/api/v1/loans/simulate").send({
      ...simulateBody,
      principalCents: 1000000,
      fixedInstallmentCents: 100000,
      scheduledPrepaymentCents: 1500000,
    });
    expect(res.status).toBe(400);
    expect((res.body as SimulationBody).errors?.map((e) => e.field)).toEqual(["fixedInstallmentCents"]);
  });

  it("only simulates the new type on the server", async () => {
    const res = await admin.post("/api/v1/loans/simulate").send({
      type: "INSTALLMENT",
      principalCents: 300000,
      installmentCount: 4,
      monthlyInterestRateBps: 1000,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
    });
    expect(res.status).toBe(400);
  });
});

describe("POST /loans with INSTALLMENT_SCHEDULED_PREPAYMENT (T-API-02, CA-CP-02)", () => {
  it("creates a DRAFT with the equivalent rate computed by the server and no installments", async () => {
    const loan = await createLoan({ ...createBody, referenceRateBps: 1000 });
    expect(loan.monthlyInterestRateBps).toBe(998);
    expect(loan.equivalentRateBps).toBe(998);
    const row = await client.query<Record<string, unknown>>(
      `select equivalent_rate_bps, monthly_interest_rate_bps, reference_rate_bps, prepayment_every_periods,
              prepayment_positions, scheduled_prepayment_cents::int as scheduled_prepayment_cents,
              fixed_installment_cents::int as fixed_installment_cents, installment_amount_cents, interest_base, status
       from lending.loans where id = $1`,
      [loan.id],
    );
    expect(row.rows[0]).toEqual({
      equivalent_rate_bps: 998,
      monthly_interest_rate_bps: 998,
      reference_rate_bps: 1000,
      prepayment_every_periods: 2,
      prepayment_positions: null,
      scheduled_prepayment_cents: 133000,
      fixed_installment_cents: 200000,
      installment_amount_cents: null,
      interest_base: null,
      status: "DRAFT",
    });
    expect(await dbInstallments(loan.id)).toEqual([]);
  });

  it("stores the explicit positions as informed", async () => {
    const loan = await createLoan({ ...baseTerms, ...creationFields, prepaymentPositions: [2, 4, 6] });
    const row = await client.query<{ prepayment_positions: number[]; prepayment_every_periods: number | null }>(
      "select prepayment_positions, prepayment_every_periods from lending.loans where id = $1",
      [loan.id],
    );
    expect(row.rows[0]).toEqual({ prepayment_positions: [2, 4, 6], prepayment_every_periods: null });
  });

  it("never accepts the equivalent rate from the client", async () => {
    const res = await admin.post("/api/v1/loans").send({ ...createBody, equivalentRateBps: 1 });
    expect(res.status).toBe(400);
  });

  it("refuses scheduled prepayment fields in the other types", async () => {
    const res = await admin.post("/api/v1/loans").send({
      personId: PERSON_ID,
      type: "INSTALLMENT",
      principalCents: 300000,
      installmentCount: 4,
      monthlyInterestRateBps: 1000,
      scheduledPrepaymentCents: 1000,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
      lateFeeBps: 500,
      lateInterestMonthlyBps: 100,
      gracePeriodDays: 5,
    });
    expect(res.status).toBe(400);
  });
});

describe("editing", () => {
  it("a DRAFT recalculates the equivalent rate and swaps periodicity for positions", async () => {
    const loan = await createLoan();
    const res = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ prepaymentPositions: [6], scheduledPrepaymentCents: 399000 });
    expect(res.status).toBe(200);
    const row = await client.query<{
      equivalent_rate_bps: number;
      monthly_interest_rate_bps: number;
      prepayment_every_periods: number | null;
      prepayment_positions: number[] | null;
    }>(
      "select equivalent_rate_bps, monthly_interest_rate_bps, prepayment_every_periods, prepayment_positions from lending.loans where id = $1",
      [loan.id],
    );
    // total 6 × 2.000,00 + 3.990,00 = 15.990,00: mesmos juros, mesma taxa; a lista agora é explícita
    expect(row.rows[0]).toEqual({
      equivalent_rate_bps: 998,
      monthly_interest_rate_bps: 998,
      prepayment_every_periods: null,
      prepayment_positions: [6],
    });
  });

  it("RF-204: a DRAFT accepts a new fixed installment and positions, storing them and recalculating", async () => {
    const loan = await createLoan();
    const res = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ fixedInstallmentCents: 210000, prepaymentPositions: [3, 6], scheduledPrepaymentCents: 100000 });
    expect(res.status).toBe(200);
    const row = await client.query<Record<string, unknown>>(
      `select fixed_installment_cents::int as fixed_installment_cents, scheduled_prepayment_cents::int as scheduled_prepayment_cents,
              prepayment_positions, prepayment_every_periods, equivalent_rate_bps, status
       from lending.loans where id = $1`,
      [loan.id],
    );
    expect(row.rows[0]).toMatchObject({
      fixed_installment_cents: 210000,
      scheduled_prepayment_cents: 100000,
      prepayment_positions: [3, 6],
      prepayment_every_periods: null,
      status: "DRAFT",
    });
    // 6 × 2.100,00 + 2 × 1.000,00 = 14.600,00 contra 10.000,00 emprestados: a taxa equivalente muda
    expect(row.rows[0]?.["equivalent_rate_bps"]).not.toBe(998);
  });

  it("a DRAFT refuses an edit that makes the total pass no longer the principal", async () => {
    const loan = await createLoan();
    const res = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ principalCents: 5000000 });
    expect(res.status).toBe(400);
  });

  it("a DRAFT refuses a rate in this type, and scheduled fields in another type", async () => {
    const loan = await createLoan();
    const rate = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ monthlyInterestRateBps: 1000 });
    expect(rate.status).toBe(400);
    const other = await admin
      .patch(`/api/v1/loans/${loan.id}`)
      .set("If-Match", String(loan.version))
      .send({ type: "INSTALLMENT", monthlyInterestRateBps: 1000, scheduledPrepaymentCents: 1000 });
    expect(other.status).toBe(400);
  });

  it("T-API-04 (CA-CP-08, RN-CP07): an ACTIVE contract is not edited", async () => {
    const active = await activate(await createLoan());
    const current = await detail(active.id);
    expect(current.status).toBe("ACTIVE");
    const version = (await admin.get(`/api/v1/loans/${active.id}`)).body as { version: number };
    const amend = await admin
      .post(`/api/v1/loans/${active.id}/amend`)
      .set("If-Match", String(version.version))
      .send({ principalCents: 900000 });
    expect(amend.status).toBe(422);
    expect((amend.body as LoanBody).code).toBe("LOAN_NOT_EDITABLE");
    const patch = await admin
      .patch(`/api/v1/loans/${active.id}`)
      .set("If-Match", String(version.version))
      .send({ principalCents: 900000 });
    expect(patch.status).toBe(422);
    expect(await dbInstallments(active.id)).toHaveLength(6);
  });
});

describe("activation (T-API-03, CA-CP-03)", () => {
  it("stores the 6 installments with fixed + prepayment of the month and principal/interest by RN-CP03", async () => {
    const active = await activate(await createLoan());
    const rows = await dbInstallments(active.id);
    expect(rows.map((r) => r.due_date)).toEqual(DUE_DATES);
    expect(rows.map((r) => r.total_cents)).toEqual(TOTALS);
    expect(rows.map((r) => r.principal_cents)).toEqual(PRINCIPALS);
    expect(rows.map((r) => r.interest_cents)).toEqual(INTERESTS);
    expect(rows.map((r) => r.scheduled_prepayment_cents)).toEqual([null, 133000, null, 133000, null, 133000]);
    expect(rows.reduce((sum, r) => sum + r.principal_cents, 0)).toBe(1000000);
    expect(rows.reduce((sum, r) => sum + r.interest_cents, 0)).toBe(599000);
  });

  it("stores the same installments when the contract was made by positions", async () => {
    const active = await activate(
      await createLoan({ ...baseTerms, ...creationFields, prepaymentPositions: [2, 4, 6] }),
    );
    expect((await dbInstallments(active.id)).map((r) => r.total_cents)).toEqual(TOTALS);
  });

  it("refuses a first due date that is not after the disbursement", async () => {
    const loan = await createLoan();
    const res = await admin
      .post(`/api/v1/loans/${loan.id}/activate`)
      .set("If-Match", String(loan.version))
      .send({ disbursedAt: "2026-12-20", accountId: ACCOUNT_ID });
    expect(res.status).toBe(422);
    expect(await dbInstallments(loan.id)).toEqual([]);
  });

  it("emits LoanActivated as before and no prepayment event or payment", async () => {
    const active = await activate(await createLoan());
    const events = await client.query<{ type: string; payload: Record<string, unknown> }>(
      "select event_type as type, payload from core.outbox where aggregate_id = $1",
      [active.id],
    );
    expect(events.rows.map((e) => e.type)).toEqual(["LoanActivated"]);
    expect(Object.keys(events.rows[0]?.payload ?? {})).not.toContain("prepaymentPrincipalCents");
    expect((await client.query("select 1 from payments.payments")).rows).toHaveLength(0);
  });
});

describe("GET /loans/{id}", () => {
  it("in DRAFT returns the frozen terms and no installments", async () => {
    const loan = await createLoan({ ...createBody, referenceRateBps: 1000 });
    const view = await detail(loan.id);
    expect(view.status).toBe("DRAFT");
    expect(view.equivalentRateBps).toBe(998);
    expect(view.referenceRateBps).toBe(1000);
    expect(view.prepaymentEveryPeriods).toBe(2);
    expect(view.prepaymentPositions).toBeNull();
    expect(view.scheduledPrepaymentCents).toBe(133000);
    expect(view.installments).toEqual([]);
  });

  it("when ACTIVE returns the stored installments, the totals and the prepayment of the month", async () => {
    const active = await activate(await createLoan());
    const view = await detail(active.id);
    expect(view.totalCents).toBe(1599000);
    expect(view.interestCents).toBe(599000);
    expect(view.outstandingCents).toBe(1599000);
    expect(view.installments.map((i) => i.totalCents)).toEqual(TOTALS);
    expect(view.installments.map((i) => i.scheduledPrepaymentCents)).toEqual([
      null,
      133000,
      null,
      133000,
      null,
      133000,
    ]);
  });

  it("other types show no scheduled prepayment fields", async () => {
    const loan = await createLoan({
      personId: PERSON_ID,
      type: "INSTALLMENT",
      principalCents: 300000,
      installmentCount: 4,
      monthlyInterestRateBps: 1000,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
      lateFeeBps: 500,
      lateInterestMonthlyBps: 100,
      gracePeriodDays: 5,
    });
    const view = await detail(loan.id);
    expect(view.equivalentRateBps).toBeNull();
    expect(view.prepaymentPositions).toBeNull();
    expect(view.scheduledPrepaymentCents).toBeNull();
  });
});

describe("payment, payoff and prepayment (T-API-06, T-API-07, RN-CP04, RN-CP05)", () => {
  it("one payment of the month's total settles installment 2; it is a REGULAR payment with no prepayment kind", async () => {
    const active = await activate(await createLoan(createPastBody), "2026-05-20");
    await pay(active.id, "2026-06-20", 200000);
    await pay(active.id, "2026-07-20", 333000);
    const view = await detail(active.id);
    expect(view.installments.map((i) => i.status).slice(0, 3)).toEqual(["PAID", "PAID", "OVERDUE"]);
    const payments = await client.query<{ kind: string }>("select kind from payments.payments");
    expect(payments.rows.map((p) => p.kind)).toEqual(["REGULAR", "REGULAR"]);
    const allocations = await client.query<{ kind: string; installment_id: string | null }>(
      "select kind, installment_id from payments.payment_allocations",
    );
    expect(allocations.rows.every((a) => a.kind === "PAYMENT" && a.installment_id !== null)).toBe(true);
    const events = await client.query<{ payload: Record<string, unknown> }>(
      "select payload from core.outbox where event_type = 'PaymentConfirmed'",
    );
    expect(events.rows).toHaveLength(2);
    expect(events.rows.every((e) => !("prepaymentPrincipalCents" in e.payload))).toBe(true);
  });

  it("a late payment of installment 2 pays charges first, then interest, then principal", async () => {
    const active = await activate(await createLoan(createPastBody), "2026-05-20");
    await pay(active.id, "2026-06-20", 200000);
    // 12 dias depois do vencimento (20/01), fora da carência de 5 dias: multa de 5% e mora de 1% a.m. sobre 333.000
    await pay(active.id, "2026-08-01", 20000);
    const rows = await client.query<{
      late_charges_cents: number;
      interest_cents: number;
      principal_cents: number;
      number: number;
    }>(
      `select a.late_charges_cents::int as late_charges_cents, a.interest_cents::int as interest_cents,
              a.principal_cents::int as principal_cents, i.number
       from payments.payment_allocations a join lending.installments i on i.id = a.installment_id
       join payments.payments p on p.id = a.payment_id where p.paid_at = '2026-08-01'`,
    );
    expect(rows.rows).toHaveLength(1);
    const [allocation] = rows.rows;
    expect(allocation?.number).toBe(1 + 1);
    // multa 5% de 333.000 = 16.650, mais mora pro rata; os 20.000 acabam em encargos + juros, sem tocar o principal
    expect(allocation?.late_charges_cents).toBeGreaterThanOrEqual(16650);
    expect(
      (allocation?.late_charges_cents ?? 0) + (allocation?.interest_cents ?? 0) + (allocation?.principal_cents ?? 0),
    ).toBe(20000);
    expect(allocation?.principal_cents).toBe(0);
  });

  it("payoff after 3 installments is the open principal + interest of installments 4 to 6, no future interest", async () => {
    const active = await activate(await createLoan(createPastBody), "2026-05-20");
    await pay(active.id, "2026-06-20", 200000);
    await pay(active.id, "2026-07-20", 333000);
    await pay(active.id, "2026-08-20", 200000);
    const res = await admin.get(`/api/v1/loans/${active.id}/payoff-quote?date=2026-08-21`);
    expect(res.status).toBe(200);
    const quote = res.body as {
      amountCents: number;
      principalCents: number;
      interestCents: number;
      lateChargesCents: number;
    };
    expect(quote.principalCents).toBe(166666 + 166666 + 166670);
    expect(quote.interestCents).toBe(166334 + 33334 + 166330);
    expect(quote.lateChargesCents).toBe(0);
    expect(quote.amountCents).toBe(333000 + 200000 + 333000);
  });

  it("refuses a PREPAYMENT payment and the prepayment quote on this type", async () => {
    const active = await activate(await createLoan(createPastBody), "2026-05-20");
    const quote = await admin.get(`/api/v1/loans/${active.id}/prepayment-quote?amountCents=100000`);
    expect(quote.status).toBe(422);
    expect((quote.body as LoanBody).code).toBe("PREPAYMENT_NOT_ALLOWED");
    const payment = await admin.post("/api/v1/payments").send({
      loanId: active.id,
      accountId: ACCOUNT_ID,
      paidAt: "2026-06-10",
      amountCents: 100000,
      method: "CASH",
      kind: "PREPAYMENT",
    });
    expect(payment.status).toBe(422);
    expect((payment.body as LoanBody).code).toBe("PREPAYMENT_NOT_ALLOWED");
  });

  it("T-API-08 / RFC-009 §3.8: a renewal of this type becomes a regular INSTALLMENT contract", async () => {
    const active = await activate(await createLoan(createPastBody), "2026-05-20");
    await pay(active.id, "2026-06-20", 200000);
    const version = ((await admin.get(`/api/v1/loans/${active.id}`)).body as { version: number }).version;
    const res = await admin
      .post(`/api/v1/loans/${active.id}/renegotiate`)
      .set("If-Match", String(version))
      .send({ firstDueDate: "2026-12-20", installmentCount: 3 });
    expect(res.status).toBe(201);
    const draft = res.body as { type: string; principalCents: number };
    expect(draft.type).toBe("INSTALLMENT");
    // saldo = o que falta das 5 parcelas (1.399.000, sem juro futuro) mais os encargos das parcelas já vencidas
    expect(draft.principalCents).toBeGreaterThanOrEqual(1599000 - 200000);
  });

  it("a renegotiation cannot choose this type for the new contract", async () => {
    const active = await activate(await createLoan(createPastBody), "2026-05-20");
    const version = ((await admin.get(`/api/v1/loans/${active.id}`)).body as { version: number }).version;
    const res = await admin
      .post(`/api/v1/loans/${active.id}/renegotiate`)
      .set("If-Match", String(version))
      .send({ firstDueDate: "2026-12-20", installmentCount: 3, type: "INSTALLMENT_SCHEDULED_PREPAYMENT" });
    expect(res.status).toBe(400);
  });

  it("a draft of INTEREST_ONLY can be switched to this type, dropping the interest base", async () => {
    const open = await createLoan({
      personId: PERSON_ID,
      type: "INTEREST_ONLY",
      principalCents: 500000,
      monthlyInterestRateBps: 1000,
      fixedInstallmentCents: 60000,
      interestBase: "CURRENT_BALANCE",
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
      lateFeeBps: 200,
      lateInterestMonthlyBps: 100,
      gracePeriodDays: 0,
    });
    const res = await admin.patch(`/api/v1/loans/${open.id}`).set("If-Match", String(open.version)).send({
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      principalCents: 1000000,
      installmentCount: 6,
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentEveryPeriods: 2,
    });
    expect(res.status).toBe(200);
    const row = await client.query<{ interest_base: string | null; equivalent_rate_bps: number }>(
      "select interest_base, equivalent_rate_bps from lending.loans where id = $1",
      [open.id],
    );
    expect(row.rows[0]).toEqual({ interest_base: null, equivalent_rate_bps: 998 });
  });

  it("a contract with a daily frequency is activated with daily due dates", async () => {
    const loan = await createLoan({ ...createBody, frequency: { unit: "DAY", interval: 30 } });
    const active = await activate(loan);
    const rows = await dbInstallments(active.id);
    expect(rows.map((r) => r.due_date).slice(0, 2)).toEqual(["2026-12-20", "2027-01-19"]);
  });

  describe("renegotiation to this type (RFC-009 §3.8, RF-209)", () => {
    const rolloverBody = {
      firstDueDate: "2027-01-20",
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      installmentCount: 6,
      fixedInstallmentCents: 300000,
      scheduledPrepaymentCents: 200000,
      prepaymentEveryPeriods: 3,
    };

    it("creates a DRAFT with the open balance as principal and the server-computed equivalent rate", async () => {
      const origin = await activate(await createLoan(), "2026-12-01");
      const originDetail = await detail(origin.id);
      const res = await admin.post(`/api/v1/loans/${origin.id}/renegotiate`).send(rolloverBody);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      const created = res.body as { id: string; principalCents: number; originLoanId: string };
      expect(created.originLoanId).toBe(origin.id);
      expect(created.principalCents).toBe(originDetail.outstandingCents);
      const row = await client.query<{
        status: string;
        type: string;
        equivalent_rate_bps: number;
        monthly_interest_rate_bps: number;
        fixed_installment_cents: number;
        scheduled_prepayment_cents: number;
        prepayment_every_periods: number;
        principal_cents: number;
      }>(
        `select status, type, equivalent_rate_bps, monthly_interest_rate_bps, fixed_installment_cents::int as fixed_installment_cents,
                scheduled_prepayment_cents::int as scheduled_prepayment_cents, prepayment_every_periods,
                principal_cents::int as principal_cents
         from lending.loans where id = $1`,
        [created.id],
      );
      const stored = row.rows[0];
      expect(stored).toMatchObject({
        status: "DRAFT",
        type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
        fixed_installment_cents: 300000,
        scheduled_prepayment_cents: 200000,
        prepayment_every_periods: 3,
        principal_cents: originDetail.outstandingCents,
      });
      expect(stored?.equivalent_rate_bps).toBeGreaterThan(0);
      expect(stored?.monthly_interest_rate_bps).toBe(stored?.equivalent_rate_bps);
    });

    it.each([
      { name: "a missing reinforcement value", change: { scheduledPrepaymentCents: undefined } },
      { name: "a client rate", change: { monthlyInterestRateBps: 1000 } },
      { name: "both periodicity and positions", change: { prepaymentPositions: [3] } },
      {
        name: "a total that does not pass the balance",
        change: { fixedInstallmentCents: 1, scheduledPrepaymentCents: 1 },
      },
    ])("refuses $name", async ({ change }) => {
      const origin = await activate(await createLoan(), "2026-12-01");
      const res = await admin.post(`/api/v1/loans/${origin.id}/renegotiate`).send({ ...rolloverBody, ...change });
      expect(res.status).toBe(400);
    });

    it("refuses reinforcement fields on another type", async () => {
      const origin = await activate(await createLoan(), "2026-12-01");
      const res = await admin
        .post(`/api/v1/loans/${origin.id}/renegotiate`)
        .send({ firstDueDate: "2027-01-20", type: "INSTALLMENT", installmentCount: 3, scheduledPrepaymentCents: 100 });
      expect(res.status).toBe(400);
    });
  });
});
