import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { DATABASE_HANDLE, type Database } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { OpenEndedInstallmentsPoller } from "../../lending/infra/open-ended-poller";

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
type Allocation = {
  installmentNumber: number;
  dueDate: string;
  lateChargesCents: number;
  interestCents: number;
  principalCents: number;
  installmentStatusAfter: string;
};
type DiscountAllocation = {
  installmentNumber: number;
  dueDate: string;
  lateChargesCents: number;
  interestCents: number;
};
type PreviewBody = {
  allocations: Allocation[];
  totals: { lateChargesCents: number; interestCents: number; principalCents: number };
  paysOff: boolean;
  prepaymentPrincipalCents: number;
  autoPrepayment: boolean;
  discountCents: number;
  discountAllocations: DiscountAllocation[];
  code?: string;
};
type PaymentBody = Body & {
  kind: string;
  status: string;
  loanStatus: string;
  prepaymentPrincipalCents: number;
  allocations: Omit<Allocation, "dueDate" | "installmentStatusAfter">[];
};
type InstallmentRow = { number: number; due_date: string; principal_cents: number; interest_cents: number };
type LoanDetail = {
  status: string;
  openEnded: { unscheduledPrincipalCents: number } | null;
  installments: { number: number; paidCents: number; status: string }[];
};
type Result<T> = { status: number; body: T };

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
  // A sessão nasce no "hoje" mais distante dos cenários (2027-02-01); com relógio real ela venceria por inatividade.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-02-01T15:00:00Z"));
  admin = await loginAsAdmin(await app.getUrl(), client);
  vi.useRealTimers();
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

async function installments(id: string): Promise<InstallmentRow[]> {
  const result = await client.query<InstallmentRow>(
    `select number, to_char(due_date, 'YYYY-MM-DD') as due_date, principal_cents, interest_cents
     from lending.installments where loan_id = $1 order by number`,
    [id],
  );
  return result.rows;
}

async function preview(loanId: string, payload: Record<string, unknown>): Promise<Result<PreviewBody>> {
  const res = await admin.post("/api/v1/payments/allocation-preview").send({ loanId, ...payload });
  return { status: res.status, body: res.body as PreviewBody };
}

async function createPayment(loanId: string, payload: Record<string, unknown>): Promise<PaymentBody> {
  const res = await admin.post("/api/v1/payments").send({ loanId, accountId: ACCOUNT_ID, method: "PIX", ...payload });
  expect(res.status).toBe(201);
  return res.body as PaymentBody;
}

async function confirmPayment(payment: PaymentBody): Promise<PaymentBody> {
  const res = await admin
    .post(`/api/v1/payments/${payment.id}/confirm`)
    .set("If-Match", String(payment.version))
    .send({});
  expect(res.status).toBe(200);
  return res.body as PaymentBody;
}

async function reversePayment(payment: PaymentBody, reason = "lançado por engano"): Promise<Result<PaymentBody>> {
  const res = await admin
    .post(`/api/v1/payments/${payment.id}/reverse`)
    .set("If-Match", String(payment.version))
    .send({ reason });
  return { status: res.status, body: res.body as PaymentBody };
}

type AllocationRow = { installment_id: string | null; principal_cents: number; kind: string };
async function allocationRows(paymentId: string): Promise<AllocationRow[]> {
  const result = await client.query<AllocationRow>(
    `select installment_id, principal_cents::int as principal_cents, kind
       from payments.payment_allocations where payment_id = $1 order by kind`,
    [paymentId],
  );
  return result.rows;
}

type EventPayload = { allocations: unknown[]; prepaymentPrincipalCents?: number };
async function outboxPayload(type: string): Promise<EventPayload | undefined> {
  const result = await client.query<{ payload: EventPayload }>(
    "select payload from core.outbox where event_type = $1",
    [type],
  );
  return result.rows[0]?.payload;
}

async function loanDetail(id: string): Promise<LoanDetail> {
  const res = await admin.get(`/api/v1/loans/${id}`);
  return res.body as LoanDetail;
}

// Cenário 1: prévia comum paga a parcela da vez com juros e principal, sem reforço.
describe("Pagamentos em Juros mensais com reforço: prévia", () => {
  it("previews a regular payment that pays the current installment with no prepayment", async () => {
    const loan = await activeLoan();
    const { status, body } = await preview(loan.id, { amountCents: 60000, paidAt: "2026-11-14" });
    expect(status).toBe(200);
    expect(body.allocations).toEqual([
      {
        installmentNumber: 1,
        dueDate: "2026-12-14",
        lateChargesCents: 0,
        interestCents: 50000,
        principalCents: 10000,
        installmentStatusAfter: "PAID",
      },
    ]);
    expect(body.totals).toEqual({ lateChargesCents: 0, interestCents: 50000, principalCents: 10000 });
    expect(body.prepaymentPrincipalCents).toBe(0);
    expect(body.autoPrepayment).toBe(false);
  });

  // Cenário 2: o excedente de um pagamento comum abate o não parcelado e vira reforço automático.
  it("previews a regular payment whose excess reduces the unscheduled principal", async () => {
    const loan = await activeLoan();
    const { status, body } = await preview(loan.id, { amountCents: 70000, paidAt: "2026-11-14" });
    expect(status).toBe(200);
    expect(body.allocations).toEqual([
      {
        installmentNumber: 1,
        dueDate: "2026-12-14",
        lateChargesCents: 0,
        interestCents: 50000,
        principalCents: 10000,
        installmentStatusAfter: "PAID",
      },
    ]);
    expect(body.prepaymentPrincipalCents).toBe(10000);
    expect(body.autoPrepayment).toBe(true);
    expect(body.totals.lateChargesCents + body.totals.interestCents + body.totals.principalCents).toBe(60000);
    expect(
      body.totals.lateChargesCents +
        body.totals.interestCents +
        body.totals.principalCents +
        body.prepaymentPrincipalCents,
    ).toBe(70000);
  });

  // Cenário 3: reforço puro não paga parcela não vencida: vai inteiro ao não parcelado.
  it("previews a pure prepayment that goes only to the unscheduled principal", async () => {
    const loan = await activeLoan();
    const { status, body } = await preview(loan.id, {
      amountCents: 100000,
      paidAt: "2026-11-14",
      kind: "PREPAYMENT",
    });
    expect(status).toBe(200);
    expect(body.allocations).toEqual([]);
    expect(body.prepaymentPrincipalCents).toBe(100000);
    expect(body.autoPrepayment).toBe(false);
  });

  // Cenário 4: reforço acima do não parcelado paga as parcelas gravadas; acima do saldo é recusado.
  it("previews a prepayment that pays off the whole balance and refuses more", async () => {
    const loan = await activeLoan();
    const payoff = await preview(loan.id, { amountCents: 550000, paidAt: "2026-11-14", kind: "PREPAYMENT" });
    expect(payoff.status).toBe(200);
    expect(payoff.body.prepaymentPrincipalCents).toBe(490000);
    expect(payoff.body.allocations).toEqual([
      {
        installmentNumber: 1,
        dueDate: "2026-12-14",
        lateChargesCents: 0,
        interestCents: 50000,
        principalCents: 10000,
        installmentStatusAfter: "PAID",
      },
    ]);
    expect(payoff.body.paysOff).toBe(true);
    const tooMuch = await preview(loan.id, { amountCents: 550001, paidAt: "2026-11-14", kind: "PREPAYMENT" });
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.code).toBe("PAYMENT_EXCEEDS_BALANCE");
  });

  // Cenário 5: desconto na quitação abate só juros e encargos, nunca o não parcelado.
  it("previews a payoff with discount and refuses discount above the ceiling or outside a payoff", async () => {
    const loan = await activeLoan();
    const discounted = await preview(loan.id, { amountCents: 500000, paidAt: "2026-11-14", discountCents: 50000 });
    expect(discounted.status).toBe(200);
    expect(discounted.body.prepaymentPrincipalCents).toBe(490000);
    expect(discounted.body.allocations).toEqual([
      {
        installmentNumber: 1,
        dueDate: "2026-12-14",
        lateChargesCents: 0,
        interestCents: 0,
        principalCents: 10000,
        installmentStatusAfter: "PAID",
      },
    ]);
    expect(discounted.body.discountAllocations).toEqual([
      { installmentNumber: 1, dueDate: "2026-12-14", lateChargesCents: 0, interestCents: 50000 },
    ]);
    expect(discounted.body.discountCents).toBe(50000);
    expect(discounted.body.paysOff).toBe(true);

    const aboveCeiling = await preview(loan.id, { amountCents: 499999, paidAt: "2026-11-14", discountCents: 50001 });
    expect(aboveCeiling.status).toBe(422);
    expect(aboveCeiling.body.code).toBe("DISCOUNT_EXCEEDS_LIMIT");

    const notPayoff = await preview(loan.id, { amountCents: 520000, paidAt: "2026-11-14", discountCents: 20000 });
    expect(notPayoff.status).toBe(422);
    expect(notPayoff.body.code).toBe("DISCOUNT_REQUIRES_PAYOFF");
  });

  it("previews a payoff whose cash is only the unscheduled principal: the installments' interest is all discount", async () => {
    // parcela fixa = juros: a parcela não amortiza, então o principal todo segue não parcelado (RFC-007 D-09)
    const draft = await createLoan({ fixedInstallmentCents: 50000 });
    await admin
      .post(`/api/v1/loans/${draft.id}/activate`)
      .set("If-Match", String(draft.version))
      .send({ disbursedAt: "2026-11-14", accountId: ACCOUNT_ID });
    await confirmPayment(await createPayment(draft.id, { amountCents: 50000, paidAt: "2026-11-14" }));
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
    const res = await preview(draft.id, { amountCents: 500000, paidAt: "2026-12-20", discountCents: 50000 });
    expect(res.status).toBe(200);
    expect(res.body.allocations).toEqual([]);
    expect(res.body.prepaymentPrincipalCents).toBe(500000);
    expect(res.body.discountAllocations).toEqual([
      { installmentNumber: 2, dueDate: "2027-01-14", lateChargesCents: 0, interestCents: 50000 },
    ]);
    expect(res.body.paysOff).toBe(true);
  });

  // Cenário 6: reforço só existe em INTEREST_ONLY.
  it("refuses a prepayment preview on an active installment loan", async () => {
    const draft = await createLoan({
      type: "INSTALLMENT",
      installmentCount: 6,
      fixedInstallmentCents: undefined,
      interestBase: undefined,
    });
    const activated = await admin
      .post(`/api/v1/loans/${draft.id}/activate`)
      .set("If-Match", String(draft.version))
      .send({ disbursedAt: "2026-11-14", accountId: ACCOUNT_ID });
    expect(activated.status).toBe(200);
    const { status, body } = await preview(draft.id, {
      amountCents: 100000,
      paidAt: "2026-11-14",
      kind: "PREPAYMENT",
    });
    expect(status).toBe(422);
    expect(body.code).toBe("PREPAYMENT_NOT_ALLOWED");
  });
});

describe("Pagamentos em Juros mensais com reforço: confirmação e estorno", () => {
  // Cenário 7: reforço confirmado grava alocação sem parcela, evento com reforço e reduz o não parcelado.
  it("confirms a prepayment and stores the allocation without an installment", async () => {
    const loan = await activeLoan();
    const created = await createPayment(loan.id, {
      amountCents: 100000,
      paidAt: "2026-11-14",
      kind: "PREPAYMENT",
    });
    expect(created.kind).toBe("PREPAYMENT");
    const confirmed = await confirmPayment(created);
    expect(confirmed.status).toBe("CONFIRMED");
    expect(confirmed.kind).toBe("PREPAYMENT");
    expect(confirmed.prepaymentPrincipalCents).toBe(100000);
    expect(await allocationRows(confirmed.id)).toEqual([
      { installment_id: null, principal_cents: 100000, kind: "PAYMENT" },
    ]);
    const event = await outboxPayload("PaymentConfirmed");
    expect(event?.allocations).toEqual([]);
    expect(event?.prepaymentPrincipalCents).toBe(100000);
    const detail = await loanDetail(loan.id);
    expect(detail.openEnded?.unscheduledPrincipalCents).toBe(390000);
  });

  // Cenário 8: a confirmação grava a parcela do período antes de alocar; a parcela 1 fica paga.
  it("confirms a regular payment on the due date after writing the next installment", async () => {
    const loan = await activeLoan();
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    const created = await createPayment(loan.id, { amountCents: 60000, paidAt: "2026-12-14" });
    const confirmed = await confirmPayment(created);
    expect(confirmed.status).toBe("CONFIRMED");
    expect(await installments(loan.id)).toEqual([
      { number: 1, due_date: "2026-12-14", principal_cents: 10000, interest_cents: 50000 },
      { number: 2, due_date: "2027-01-14", principal_cents: 11000, interest_cents: 49000 },
    ]);
    const detail = await loanDetail(loan.id);
    expect(detail.installments[0]).toMatchObject({ number: 1, paidCents: 60000, status: "PAID" });
  });

  // Cenário 9: estornar o reforço sem parcela nova depois dele devolve o não parcelado e publica o evento.
  it("reverses a prepayment with no later installment and restores the unscheduled principal", async () => {
    const loan = await activeLoan();
    const created = await createPayment(loan.id, {
      amountCents: 100000,
      paidAt: "2026-11-14",
      kind: "PREPAYMENT",
    });
    const confirmed = await confirmPayment(created);
    const reversed = await reversePayment(confirmed, "reforço lançado por engano");
    expect(reversed.status).toBe(200);
    expect(reversed.body.status).toBe("REVERSED");
    const detail = await loanDetail(loan.id);
    expect(detail.openEnded?.unscheduledPrincipalCents).toBe(490000);
    const event = await outboxPayload("PaymentReversed");
    expect(event?.prepaymentPrincipalCents).toBe(100000);
  });

  // Cenário 10: um reforço com parcela gravada depois dele não pode ser estornado.
  it("blocks the reversal of a prepayment after a later installment was written", async () => {
    const loan = await activeLoan();
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    const poller = new OpenEndedInstallmentsPoller(db);
    // A parcela 2 precisa existir antes da confirmação (e antes da parcela 3) para o estorno ser bloqueado.
    expect(await poller.run(new Date())).toBe(1);
    const created = await createPayment(loan.id, {
      amountCents: 100000,
      paidAt: "2026-12-14",
      kind: "PREPAYMENT",
    });
    const confirmed = await confirmPayment(created);
    vi.setSystemTime(new Date("2027-01-14T15:00:00Z"));
    expect(await poller.run(new Date())).toBe(1);
    const blocked = await reversePayment(confirmed, "reforço lançado por engano");
    expect(blocked.status).toBe(422);
    expect(blocked.body.code).toBe("REVERSAL_BLOCKED_BY_LATER_INSTALLMENT");
    const stored = await client.query<{ status: string; version: number }>(
      "select status, version from payments.payments where id = $1",
      [confirmed.id],
    );
    expect(stored.rows[0]).toEqual({ status: "CONFIRMED", version: 2 });
  });

  // Cenário 11: reforço que cobre o saldo inteiro quita o contrato.
  it("pays off the loan when the prepayment covers the whole balance", async () => {
    const loan = await activeLoan();
    const created = await createPayment(loan.id, {
      amountCents: 550000,
      paidAt: "2026-11-14",
      kind: "PREPAYMENT",
    });
    const confirmed = await confirmPayment(created);
    expect(confirmed.status).toBe("CONFIRMED");
    expect(confirmed.loanStatus).toBe("PAID_OFF");
    expect(confirmed.prepaymentPrincipalCents).toBe(490000);
    const detail = await loanDetail(loan.id);
    expect(detail.status).toBe("PAID_OFF");
  });
});
