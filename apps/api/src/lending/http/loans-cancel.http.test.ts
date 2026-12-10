import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loanCancellationResponse } from "@pilla/schemas";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { dispatchOutbox } from "../../core/infra/outbox-dispatcher";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { treasuryOutboxConsumers } from "../../treasury/public/outbox-consumers";
import { CANCEL_BLOCK_DETAIL } from "../application/cancel-messages";

// ADR-0025: cancelar contrato lançado por engano. Marca CANCELLED com motivo, estorna pagamentos e desembolso
// pelo outbox na mesma transação e deixa o Caixa como antes do contrato.
const env: ApiEnv = { host: "127.0.0.1", port: 3000, databaseUrl: "postgres://u:p@127.0.0.1:1/pilla" };
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(3);
const USER = uuid(6);
const LOAN = uuid(11);
const OTHER = uuid(12);
const TODAY = "2026-12-05";
let counter = 100;
const nextId = (): string => uuid(++counter);

type Body = {
  id?: string;
  status?: string;
  version?: number;
  code?: string;
  detail?: string;
  block?: string | null;
  allowed?: boolean;
};
type PaymentDb = { id: string; status: string; reversal_reason: string | null; rejection_reason: string | null };

let client: PGlite;
let db: PgliteDatabase;
let admin: AdminAgent;
let app: INestApplication;
let baseUrl: string;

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
  baseUrl = await app.getUrl();
  admin = await loginAsAdmin(baseUrl, client);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  for (const table of [
    "core.audit_log",
    "core.processed_events",
    "core.outbox",
    "treasury.ledger_entries",
    "payments.pix_charges",
    "payments.payment_allocations",
    "payments.payments",
    "lending.installments",
    "lending.loans",
    "treasury.accounts",
    "people.persons",
  ]) {
    await client.query(`delete from ${table}`);
  }
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')`,
    [PERSON],
  );
  await client.query(`insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)`, [ACCOUNT]);
});
afterEach(() => {
  vi.useRealTimers();
});

async function seedLoan(id = LOAN, status = "ACTIVE", origin: string | null = null): Promise<void> {
  const number = id === LOAN ? "2026-0001" : "2026-0002";
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        origin_loan_id, origin_type, late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, $2, $3, 'INSTALLMENT', $4, 300000, 1000, 4, 'MONTH', 1, '2026-09-10', '2026-08-10', '2026-08-10',
        $5, $6, $7, 500, 100, 5, 1)`,
    [id, number, PERSON, status, ACCOUNT, origin, origin === null ? null : "RENEWAL"],
  );
}

const ledgerSeed = async (type: string, component: string, amount: number, source: string, id: string) =>
  client.query(
    `insert into treasury.ledger_entries
       (id, account_id, type, amount_cents, component, source_type, source_id, source_event_id, entry_date, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, '2026-09-10', $9)`,
    [nextId(), ACCOUNT, type, amount, component, source, id, nextId(), USER],
  );

// Caso real: R$ 3.000 desembolsados e dois pagamentos de R$ 1.000 confirmados (juros 300 + principal 700 cada).
async function seedCase(): Promise<{ paid: string[]; pending: string }> {
  await seedLoan();
  const installmentId = nextId();
  await client.query(
    `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
     values ($1, $2, 1, '2026-09-10', 75000, 30000, 105000)`,
    [installmentId, LOAN],
  );
  await client.query(
    `insert into treasury.ledger_entries
       (id, account_id, type, amount_cents, component, source_type, source_id, source_event_id, entry_date, created_by)
     values ($1, $2, 'DISBURSEMENT', -300000, 'PRINCIPAL', 'LOAN', $3, $4, '2026-08-10', $5)`,
    [nextId(), ACCOUNT, LOAN, nextId(), USER],
  );
  const paid: string[] = [];
  for (const paidAt of ["2026-09-10", "2026-10-09"]) {
    const id = nextId();
    paid.push(id);
    await client.query(
      `insert into payments.payments
         (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, confirmed_at)
       values ($1, $2, $3, $4, $5, 100000, 'PIX', 'ADMIN', 'CONFIRMED', $6, now())`,
      [id, LOAN, PERSON, ACCOUNT, paidAt, USER],
    );
    await client.query(
      `insert into payments.payment_allocations
         (id, payment_id, loan_id, installment_id, late_charges_cents, interest_cents, principal_cents)
       values ($1, $2, $3, $4, 0, 30000, 70000)`,
      [nextId(), id, LOAN, installmentId],
    );
    await ledgerSeed("REPAYMENT", "INTEREST", 30000, "PAYMENT", id);
    await ledgerSeed("REPAYMENT", "PRINCIPAL", 70000, "PAYMENT", id);
  }
  const pending = nextId();
  await client.query(
    `insert into payments.payments
       (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status)
     values ($1, $2, $3, $4, '2026-12-04', 100000, 'PIX', 'PORTAL', 'PENDING_REVIEW')`,
    [pending, LOAN, PERSON, ACCOUNT],
  );
  return { paid, pending };
}

function cancel(id: string, version: string | undefined, payload: object) {
  const req = admin.post(`/api/v1/loans/${id}/cancellation`);
  return (version === undefined ? req : req.set("If-Match", version)).send(payload);
}

async function ledgerTotal(): Promise<number> {
  const result = await client.query<{ total: number | null }>(
    "select coalesce(sum(amount_cents), 0)::int as total from treasury.ledger_entries",
  );
  return result.rows[0]?.total ?? 0;
}

async function loanRow(): Promise<{ status: string; cancel_reason: string | null; version: number }> {
  const result = await client.query<{ status: string; cancel_reason: string | null; version: number }>(
    "select status, cancel_reason, version from lending.loans where id = $1",
    [LOAN],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("loan missing");
  return row;
}

async function payments(): Promise<PaymentDb[]> {
  const result = await client.query<PaymentDb>(
    "select id, status, reversal_reason, rejection_reason from payments.payments order by paid_at",
  );
  return result.rows;
}

describe("POST /loans/:id/cancellation (ADR-0025)", () => {
  it("cancels with a reason, reverses payments and the disbursement, and leaves the Caixa as before the loan", async () => {
    const { paid, pending } = await seedCase();
    expect(await ledgerTotal()).toBe(-100000);
    const res = await cancel(LOAN, "1", { reason: "  cadastro duplicado  " });
    expect(res.status).toBe(200);
    expect(res.body as Body).toMatchObject({ id: LOAN, status: "CANCELLED", version: 2 });

    expect(await loanRow()).toEqual({ status: "CANCELLED", cancel_reason: "cadastro duplicado", version: 2 });
    const stored = await payments();
    expect(stored.map((p) => [p.id, p.status])).toEqual([
      [paid[0], "REVERSED"],
      [paid[1], "REVERSED"],
      [pending, "REJECTED"],
    ]);
    expect(stored[0]?.reversal_reason).toBe("cadastro duplicado");
    expect(stored[2]?.rejection_reason).toBe("cadastro duplicado");
    const open = await client.query("select 1 from payments.payment_allocations where reversed_at is null");
    expect(open.rows).toHaveLength(0);

    const audits = await client.query<{ action: string }>("select action from core.audit_log order by action");
    expect(audits.rows.map((r) => r.action).sort()).toEqual([
      "loan.cancelled_contract",
      "payment.rejected",
      "payment.reversed",
      "payment.reversed",
    ]);

    // Eventos: 2 PaymentReversed + 1 LoanDisbursementReversed; o Caixa volta a zero.
    expect(await dispatchOutbox(db, treasuryOutboxConsumers)).toEqual({ published: 3, failed: 0 });
    expect(await ledgerTotal()).toBe(0);
    // Reprocessar não duplica estornos.
    await client.query("update core.outbox set published_at = null");
    expect(await dispatchOutbox(db, treasuryOutboxConsumers)).toEqual({ published: 3, failed: 0 });
    expect(await ledgerTotal()).toBe(0);
  });

  it("reverses a payment with discount and prepayment keeping the event split (RFC-006, RFC-007)", async () => {
    await seedLoan();
    const installmentId = nextId();
    await client.query(
      `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
       values ($1, $2, 1, '2026-09-10', 75000, 30000, 105000)`,
      [installmentId, LOAN],
    );
    const paymentId = nextId();
    await client.query(
      `insert into payments.payments
         (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, confirmed_at,
          discount_cents, discount_reason)
       values ($1, $2, $3, $4, '2026-09-10', 100000, 'PIX', 'ADMIN', 'CONFIRMED', $5, now(), 15000, 'quitação')`,
      [paymentId, LOAN, PERSON, ACCOUNT, USER],
    );
    for (const [installment, kind, interest, principal] of [
      [installmentId, "PAYMENT", 15000, 75000],
      [installmentId, "DISCOUNT", 15000, 0],
      [null, "PAYMENT", 0, 10000],
    ] as const) {
      await client.query(
        `insert into payments.payment_allocations
           (id, payment_id, loan_id, installment_id, late_charges_cents, interest_cents, principal_cents, kind)
         values ($1, $2, $3, $4, 0, $5, $6, $7)`,
        [nextId(), paymentId, LOAN, installment, interest, principal, kind],
      );
    }
    expect((await cancel(LOAN, "1", { reason: "erro" })).status).toBe(200);
    const events = await client.query<{ payload: Record<string, unknown> }>(
      "select payload from core.outbox where event_type = 'PaymentReversed'",
    );
    expect(events.rows[0]?.payload).toMatchObject({
      paymentId,
      amountCents: 100000,
      allocations: [{ installmentId, lateChargesCents: 0, interestCents: 15000, principalCents: 75000 }],
      prepaymentPrincipalCents: 10000,
      discountCents: 15000,
      discountAllocations: [{ installmentId, lateChargesCents: 0, interestCents: 15000 }],
    });
  });

  it("a second cancel is refused with 422 and writes nothing more", async () => {
    await seedCase();
    expect((await cancel(LOAN, "1", { reason: "erro" })).status).toBe(200);
    const events = await client.query("select 1 from core.outbox");
    const second = await cancel(LOAN, "2", { reason: "erro" });
    expect(second.status).toBe(422);
    expect(second.body as Body).toMatchObject({
      code: "LOAN_NOT_CANCELLABLE",
      detail: CANCEL_BLOCK_DETAIL.ALREADY_CANCELLED,
    });
    expect((await client.query("select 1 from core.outbox")).rows).toHaveLength(events.rows.length);
    expect((await loanRow()).version).toBe(2);
  });

  it("cancels a PAID_OFF contract and a contract with no payments", async () => {
    await seedLoan(LOAN, "PAID_OFF");
    const res = await cancel(LOAN, "1", { reason: "quitado por engano" });
    expect(res.status).toBe(200);
    expect(await dispatchOutbox(db, treasuryOutboxConsumers)).toEqual({ published: 1, failed: 0 });
    expect(await ledgerTotal()).toBe(300000);
  });

  it.each([
    ["DRAFT", "NOT_CANCELLABLE"],
    ["WRITTEN_OFF", "NOT_CANCELLABLE"],
    ["RENEWED", "NOT_CANCELLABLE"],
  ] as const)("refuses a %s contract with 422", async (status, block) => {
    await seedLoan(LOAN, status);
    const res = await cancel(LOAN, "1", { reason: "erro" });
    expect(res.status).toBe(422);
    expect(res.body as Body).toMatchObject({ code: "LOAN_NOT_CANCELLABLE", detail: CANCEL_BLOCK_DETAIL[block] });
  });

  it("refuses a contract that came from or gave origin to a rollover", async () => {
    await seedLoan(OTHER);
    await seedLoan(LOAN, "ACTIVE", OTHER);
    const successor = await cancel(LOAN, "1", { reason: "erro" });
    expect(successor.body as Body).toMatchObject({
      code: "LOAN_NOT_CANCELLABLE",
      detail: CANCEL_BLOCK_DETAIL.FROM_ROLLOVER,
    });
    const origin = await cancel(OTHER, "1", { reason: "erro" });
    expect(origin.body as Body).toMatchObject({
      code: "LOAN_NOT_CANCELLABLE",
      detail: CANCEL_BLOCK_DETAIL.HAS_SUCCESSOR,
    });
  });

  it("validates the reason, the version and the id", async () => {
    await seedCase();
    expect((await cancel(LOAN, "1", { reason: "  " })).status).toBe(400);
    expect((await cancel(LOAN, "1", {})).status).toBe(400);
    expect((await cancel(LOAN, undefined, { reason: "erro" })).status).toBe(409);
    expect((await cancel(LOAN, "7", { reason: "erro" })).status).toBe(409);
    expect((await cancel(uuid(99), "1", { reason: "erro" })).status).toBe(404);
    expect((await loanRow()).status).toBe("ACTIVE");
    expect((await payments()).map((p) => p.status)).toEqual(["CONFIRMED", "CONFIRMED", "PENDING_REVIEW"]);
    expect((await client.query("select 1 from core.outbox")).rows).toHaveLength(0);
  });

  it("rolls everything back when a step fails in the middle", async () => {
    await seedCase();
    // O último passo (evento do desembolso) falha: o contrato e os pagamentos não podem ficar pela metade.
    await client.query(
      "alter table core.outbox add constraint tmp_fail check (event_type <> 'LoanDisbursementReversed') not valid",
    );
    try {
      const res = await cancel(LOAN, "1", { reason: "erro" });
      expect(res.status).toBe(500);
    } finally {
      await client.query("alter table core.outbox drop constraint tmp_fail");
    }
    expect((await loanRow()).status).toBe("ACTIVE");
    expect((await payments()).map((p) => p.status)).toEqual(["CONFIRMED", "CONFIRMED", "PENDING_REVIEW"]);
    expect((await client.query("select 1 from core.outbox")).rows).toHaveLength(0);
  });
});

describe("GET /loans/:id/cancellation (ADR-0025)", () => {
  it("lists the payments, the ledger entries and the disbursement that the cancellation reverses", async () => {
    const { paid } = await seedCase();
    const res = await admin.get(`/api/v1/loans/${LOAN}/cancellation`);
    expect(res.status).toBe(200);
    expect(loanCancellationResponse.parse(res.body)).toMatchObject({
      allowed: true,
      block: null,
      disbursement: { accountId: ACCOUNT, principalCents: 300000 },
    });
    const body = loanCancellationResponse.parse(res.body);
    expect(body.payments.map((p) => [p.id, p.amountCents, p.status])).toEqual([
      [paid[0], 100000, "CONFIRMED"],
      [paid[1], 100000, "CONFIRMED"],
      [expect.any(String), 100000, "PENDING_REVIEW"],
    ]);
    expect(body.ledgerEntries.map((e) => e.amountCents).sort((a, b) => a - b)).toEqual([
      -300000, 30000, 30000, 70000, 70000,
    ]);
  });

  it("a contract with no payment lists only the disbursement", async () => {
    await seedLoan();
    await ledgerSeed("DISBURSEMENT", "PRINCIPAL", -300000, "LOAN", LOAN);
    const body = loanCancellationResponse.parse((await admin.get(`/api/v1/loans/${LOAN}/cancellation`)).body);
    expect(body.payments).toEqual([]);
    expect(body.ledgerEntries.map((e) => e.amountCents)).toEqual([-300000]);
  });

  it("explains the block and lists nothing to reverse once cancelled", async () => {
    await seedCase();
    await cancel(LOAN, "1", { reason: "erro" });
    const res = await admin.get(`/api/v1/loans/${LOAN}/cancellation`);
    expect(res.body as Body).toMatchObject({ allowed: false, block: "ALREADY_CANCELLED" });
    expect(loanCancellationResponse.parse(res.body).payments).toEqual([]);
  });

  it("returns 404 for an unknown loan", async () => {
    expect((await admin.get(`/api/v1/loans/${uuid(99)}/cancellation`)).status).toBe(404);
  });
});
