import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  allocationPreviewResponse,
  paymentConfirmedV1,
  paymentResponse,
  paymentReversedV1,
  problemSchema,
} from "@pilla/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

// RFC-007 / ADR-0024: desconto na quitação antecipada (D-01 a D-12, D-16), com o banco e a API de verdade.
const env: ApiEnv = { host: "127.0.0.1", port: 3000, databaseUrl: "postgres://u:p@127.0.0.1:1/pilla" };
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(3);
const USER = uuid(4);
const LOAN = uuid(11);
const REASON = "Quitação antecipada combinada com o cliente";
let counter = 100;
const nextId = (): string => uuid(++counter);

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
  // a sessão nasce no "hoje" dos testes (2027-02-01), senão o relógio falso a deixaria vencida
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-02-01T15:00:00Z"));
  admin = await loginAsAdmin(baseUrl, client);
  vi.useRealTimers();
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // Hoje em Brasília: 2027-02-01.
  vi.setSystemTime(new Date("2027-02-01T15:00:00Z"));
  await client.query("delete from payments.payment_allocations");
  await client.query("delete from payments.payments");
  await client.query("delete from lending.installments");
  await client.query("delete from lending.loans");
  await client.query("delete from core.outbox");
  await client.query("delete from core.audit_log");
  await client.query("delete from treasury.accounts");
  await client.query("delete from people.persons");
  await client.query(
    "insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')",
    [PERSON],
  );
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)", [ACCOUNT]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function seedLoan(status = "ACTIVE"): Promise<void> {
  const draft = status === "DRAFT";
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents, status_changed_at)
     values ($1, '2026-0001', $2, 'INSTALLMENT', $3, 500000, 633, 6, 'MONTH', 1, '2026-12-14', '2026-11-14',
        $5, $4, 200, 100, 0, 500, '2026-11-14T12:00:00Z')`,
    [LOAN, PERSON, status, draft ? null : ACCOUNT, draft ? null : "2026-11-14"],
  );
}

// CA-01: seis parcelas de 1.150,00 (principal 833,33 x5 + 833,35; juros 316,67 x5 + 316,65).
async function seedCa01(): Promise<string[]> {
  const dueDates = ["2026-12-14", "2027-01-14", "2027-02-14", "2027-03-14", "2027-04-14", "2027-05-14"];
  const ids: string[] = [];
  for (const [index, dueDate] of dueDates.entries()) {
    const id = nextId();
    ids.push(id);
    const last = index === 5;
    await client.query(
      `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
       values ($1, $2, $3, $4, $5, $6, 115000)`,
      [id, LOAN, index + 1, dueDate, last ? 83335 : 83333, last ? 31665 : 31667],
    );
  }
  return ids;
}

// Parcela única de 800,00 + 200,00 de juros, vencida em 10/01/2027 (D-04).
async function seedSingle(): Promise<string> {
  const id = nextId();
  await client.query(
    `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
     values ($1, $2, 1, '2027-01-10', 80000, 20000, 100000)`,
    [id, LOAN],
  );
  return id;
}

// Parcelas 1 e 2 do CA-01 pagas em dia (sem encargos): dois pagamentos CONFIRMED com as alocações.
async function seedFirstTwoPaid(ids: string[]): Promise<void> {
  for (const [index, paidAt] of ["2026-12-14", "2027-01-14"].entries()) {
    const paymentId = nextId();
    await client.query(
      `insert into payments.payments
         (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, confirmed_at)
       values ($1, $2, $3, $4, $5, 115000, 'PIX', 'ADMIN', 'CONFIRMED', $6, now())`,
      [paymentId, LOAN, PERSON, ACCOUNT, paidAt, USER],
    );
    await client.query(
      `insert into payments.payment_allocations
         (id, payment_id, loan_id, installment_id, late_charges_cents, interest_cents, principal_cents)
       values ($1, $2, $3, $4, 0, 31667, 83333)`,
      [nextId(), paymentId, LOAN, ids[index]],
    );
  }
}

type Json = Record<string, unknown>;
type Result = { status: number; body: Json };

async function create(body: Json, key?: string): Promise<Result> {
  const call = admin.post("/api/v1/payments");
  const res = await (key === undefined ? call : call.set("Idempotency-Key", key)).send({
    loanId: LOAN,
    accountId: ACCOUNT,
    paidAt: "2027-02-01",
    method: "PIX",
    ...body,
  });
  return { status: res.status, body: res.body as Json };
}

async function confirm(id: string): Promise<Result> {
  const res = await admin.post(`/api/v1/payments/${id}/confirm`).set("If-Match", "1").send({});
  return { status: res.status, body: res.body as Json };
}

async function reverse(id: string, version = 2): Promise<Result> {
  const res = await admin
    .post(`/api/v1/payments/${id}/reverse`)
    .set("If-Match", String(version))
    .send({ reason: "lançado por engano" });
  return { status: res.status, body: res.body as Json };
}

async function preview(body: Json): Promise<Result> {
  const res = await admin
    .post("/api/v1/payments/allocation-preview")
    .send({ loanId: LOAN, paidAt: "2027-02-01", ...body });
  return { status: res.status, body: res.body as Json };
}

const idOf = (result: Result): string => String(result.body.id);

type OutboxRow = { event_type: string; payload: Json };
async function outboxOf(type: string): Promise<OutboxRow[]> {
  const result = await client.query<OutboxRow>(
    "select event_type, payload from core.outbox where event_type = $1 order by occurred_at",
    [type],
  );
  return result.rows;
}

type AllocRow = { number: number; kind: string; late: number; interest: number; principal: number; reversed: boolean };
async function allocRows(paymentId: string): Promise<AllocRow[]> {
  const result = await client.query<AllocRow>(
    `select i.number, a.kind, a.late_charges_cents::int as late, a.interest_cents::int as interest,
            a.principal_cents::int as principal, a.reversed_at is not null as reversed
       from payments.payment_allocations a join lending.installments i on i.id = a.installment_id
      where a.payment_id = $1 order by a.kind, i.number`,
    [paymentId],
  );
  return result.rows;
}

async function loanStatus(): Promise<string> {
  const result = await client.query<{ status: string }>("select status from lending.loans where id = $1", [LOAN]);
  return String(result.rows[0]?.status);
}

async function countOf(table: string): Promise<number> {
  const result = await client.query<{ n: string }>(`select count(*)::text as n from ${table}`);
  return Number(result.rows[0]?.n);
}

describe("desconto na quitação (RFC-007)", () => {
  it("D-02: registers, confirms and pays off with the discount taken from the newest interest first", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const created = await create({ amountCents: 390000, discountCents: 70000, discountReason: REASON });
    expect(created.status).toBe(201);
    expect(paymentResponse.safeParse(created.body).success).toBe(true);
    expect(created.body).toMatchObject({ discountCents: 70000, discountReason: REASON, status: "PENDING_REVIEW" });
    expect(await countOf("payments.payment_allocations")).toBe(2);

    const confirmed = await confirm(idOf(created));
    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toMatchObject({ status: "CONFIRMED", loanStatus: "PAID_OFF", discountCents: 70000 });
    expect(confirmed.body.allocations).toEqual([
      { installmentNumber: 3, lateChargesCents: 0, interestCents: 31667, principalCents: 83333 },
      { installmentNumber: 4, lateChargesCents: 0, interestCents: 24999, principalCents: 83333 },
      { installmentNumber: 5, lateChargesCents: 0, interestCents: 0, principalCents: 83333 },
      { installmentNumber: 6, lateChargesCents: 0, interestCents: 0, principalCents: 83335 },
    ]);
    const rows = await allocRows(idOf(created));
    expect(rows.filter((r) => r.kind === "DISCOUNT").map((r) => [r.number, r.interest, r.principal])).toEqual([
      [4, 6668, 0],
      [5, 31667, 0],
      [6, 31665, 0],
    ]);
    expect(rows.filter((r) => r.kind === "PAYMENT")).toHaveLength(4);
    expect(await loanStatus()).toBe("PAID_OFF");
    expect(await outboxOf("InstallmentPaid")).toHaveLength(4);
    expect(await outboxOf("LoanPaidOff")).toHaveLength(1);

    const [event] = await outboxOf("PaymentConfirmed");
    const parsed = paymentConfirmedV1.safeParse({
      id: uuid(900),
      type: "PaymentConfirmed",
      version: 1,
      occurredAt: "2027-02-01T15:00:00.000Z",
      aggregateId: idOf(created),
      payload: event?.payload,
    });
    expect(parsed.success).toBe(true);
    expect(event?.payload).toMatchObject({ amountCents: 390000, discountCents: 70000 });
    const detail = (await admin.get(`/api/v1/loans/${LOAN}`)).body as Json;
    expect(detail).toMatchObject({ status: "PAID_OFF", outstandingCents: 0, discountCents: 70000 });
    // paidCents continua só dinheiro: 2 x 115.000 + 390.000 (D-14)
    expect(detail.paidCents).toBe(620000);
  });

  it("D-16: the audit of register, confirm and reverse carries discountCents and discountReason", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const created = await create({ amountCents: 390000, discountCents: 70000, discountReason: REASON });
    await confirm(idOf(created));
    await reverse(idOf(created));
    const result = await client.query<{ action: string; after: Json }>(
      "select action, after from core.audit_log where action like 'payment.%' order by at, id",
    );
    expect(result.rows.map((r) => r.action).sort()).toEqual([
      "payment.confirmed",
      "payment.registered",
      "payment.reversed",
    ]);
    for (const row of result.rows) {
      expect(row.after).toMatchObject({ discountCents: 70000, discountReason: REASON });
    }
  });

  it("D-03: the discount at the exact ceiling is accepted and leaves only principal in cash", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const created = await create({ amountCents: 333334, discountCents: 126666, discountReason: REASON });
    expect(created.status).toBe(201);
    const confirmed = await confirm(idOf(created));
    expect(confirmed.status).toBe(200);
    const interest = (confirmed.body.allocations as { interestCents: number }[]).map((a) => a.interestCents);
    expect(interest).toEqual([0, 0, 0, 0]);
    expect(confirmed.body.loanStatus).toBe("PAID_OFF");
  });

  it("D-04 and D-05: late charges are discounted after the interest; above the ceiling is 422 with the amount", async () => {
    vi.setSystemTime(new Date("2027-01-25T15:00:00Z"));
    await seedLoan();
    await seedSingle();
    const over = await create({
      paidAt: "2027-01-25",
      amountCents: 79999,
      discountCents: 22501,
      discountReason: REASON,
    });
    expect(over.status).toBe(422);
    expect(problemSchema.safeParse(over.body).success).toBe(true);
    expect(over.body).toMatchObject({
      code: "DISCOUNT_EXCEEDS_LIMIT",
      detail: "O desconto não pode passar de R$ 225,00 (juros + encargos).",
    });
    expect(await countOf("payments.payments")).toBe(0);

    const created = await create({
      paidAt: "2027-01-25",
      amountCents: 81500,
      discountCents: 21000,
      discountReason: REASON,
    });
    expect(created.status).toBe(201);
    await confirm(idOf(created));
    const rows = await allocRows(idOf(created));
    expect(rows).toEqual([
      { number: 1, kind: "DISCOUNT", late: 1000, interest: 20000, principal: 0, reversed: false },
      { number: 1, kind: "PAYMENT", late: 1500, interest: 0, principal: 80000, reversed: false },
    ]);

    // D-13: depois da quitação não resta encargo nem saldo em nenhuma data posterior.
    const quote = await admin.get(`/api/v1/loans/${LOAN}/payoff-quote?date=2027-01-25`);
    expect(quote.status).toBe(409); // contrato PAID_OFF não tem cotação
    const detail = (await admin.get(`/api/v1/loans/${LOAN}`)).body as Json;
    expect(detail).toMatchObject({ status: "PAID_OFF", outstandingCents: 0, discountCents: 21000 });
  });

  it("D-05: a discount at the ceiling with cash of principal only is accepted", async () => {
    vi.setSystemTime(new Date("2027-01-25T15:00:00Z"));
    await seedLoan();
    await seedSingle();
    const created = await create({
      paidAt: "2027-01-25",
      amountCents: 80000,
      discountCents: 22500,
      discountReason: REASON,
    });
    expect(created.status).toBe(201);
  });

  it("D-06: cash plus discount that does not pay off is 422 DISCOUNT_REQUIRES_PAYOFF and nothing is stored", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    for (const amountCents of [300000, 400000]) {
      const res = await create({ amountCents, discountCents: 70000, discountReason: REASON });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("DISCOUNT_REQUIRES_PAYOFF");
    }
    const prev = await preview({ amountCents: 300000, discountCents: 70000 });
    expect(prev.body.code).toBe("DISCOUNT_REQUIRES_PAYOFF");
    expect(await countOf("payments.payments")).toBe(2);
  });

  it("D-07: a payment that changed the balance makes the confirmation fail and the payment stays pending", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const discounted = await create({ amountCents: 390000, discountCents: 70000, discountReason: REASON });
    const other = await create({ paidAt: "2027-01-30", amountCents: 115000, method: "CASH" });
    expect((await confirm(idOf(other))).status).toBe(200);

    const refused = await confirm(idOf(discounted));
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe("DISCOUNT_REQUIRES_PAYOFF");
    const state = await client.query<{ status: string }>("select status from payments.payments where id = $1", [
      idOf(discounted),
    ]);
    expect(state.rows[0]?.status).toBe("PENDING_REVIEW");
    expect(await allocRows(idOf(discounted))).toEqual([]);

    // com T = 345.000 (teto 94.999) o pedido novo funciona
    const again = await create({ amountCents: 250001, discountCents: 94999, discountReason: REASON });
    expect(again.status).toBe(201);
    expect((await confirm(idOf(again))).status).toBe(200);
  });

  it("D-08: the reversal undoes cash and discount, keeps PaymentReversed valid and reopens the loan", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const created = await create({ amountCents: 390000, discountCents: 70000, discountReason: REASON });
    await confirm(idOf(created));
    const reversed = await reverse(idOf(created));
    expect(reversed.status).toBe(200);
    expect(reversed.body).toMatchObject({ status: "REVERSED", loanStatus: "ACTIVE" });
    expect((await allocRows(idOf(created))).every((r) => r.reversed)).toBe(true);
    expect(await loanStatus()).toBe("ACTIVE");
    expect(await outboxOf("LoanReopened")).toHaveLength(1);

    const [event] = await outboxOf("PaymentReversed");
    const payload = event?.payload as { allocations: Record<string, number>[]; discountAllocations: Json[] };
    expect(
      paymentReversedV1.safeParse({
        id: uuid(901),
        type: "PaymentReversed",
        version: 1,
        occurredAt: "2027-02-01T15:00:00.000Z",
        aggregateId: idOf(created),
        payload,
      }).success,
    ).toBe(true);
    expect(payload).toMatchObject({ amountCents: 390000, discountCents: 70000 });
    const cash = payload.allocations.reduce(
      (s, a) => s + (a.lateChargesCents ?? 0) + (a.interestCents ?? 0) + (a.principalCents ?? 0),
      0,
    );
    expect(cash).toBe(390000);
    expect(payload.discountAllocations).toHaveLength(3);
    // o saldo de 01/02 volta a 460.000
    const detail = (await admin.get(`/api/v1/loans/${LOAN}`)).body as Json;
    expect(detail).toMatchObject({ outstandingCents: 460000, discountCents: 0 });
  });

  it("D-10: a DRAFT or WRITTEN_OFF contract refuses the discount and the database refuses a PORTAL discount", async () => {
    await seedLoan("WRITTEN_OFF");
    await seedCa01();
    const written = await create({ amountCents: 1000, discountCents: 100, discountReason: REASON });
    expect(written.status).toBe(422);
    expect(written.body.code).toBe("DISCOUNT_NOT_ALLOWED");
    await client.query("delete from lending.installments");
    await client.query("delete from lending.loans");
    await seedLoan("DRAFT");
    const draft = await preview({ amountCents: 1000, discountCents: 100 });
    expect(draft.status).toBe(422);
    expect(draft.body.code).toBe("DISCOUNT_NOT_ALLOWED");
    await client.query("delete from lending.loans");
    await seedLoan();

    const insert = (channel: string, cents: number, reason: string | null) =>
      client.query(
        `insert into payments.payments
           (id, loan_id, person_id, account_id, paid_at, amount_cents, discount_cents, discount_reason, method, channel,
            status, created_by)
         values ($1, $2, $3, $4, '2027-02-01', 1000, $5, $6, 'PIX', $7, 'PENDING_REVIEW', $8)`,
        [nextId(), LOAN, PERSON, ACCOUNT, cents, reason, channel, channel === "ADMIN" ? USER : null],
      );
    await expect(insert("PORTAL", 100, "x")).rejects.toThrow();
    await expect(insert("ADMIN", 100, null)).rejects.toThrow();
    await expect(insert("ADMIN", 100, "  ")).rejects.toThrow();
    await expect(insert("ADMIN", 0, "motivo sem desconto")).rejects.toThrow();
    const inserted = await insert("ADMIN", 100, REASON);
    expect(inserted.affectedRows).toBe(1);
  });

  it("D-11: bad shapes are 400 VALIDATION_FAILED", async () => {
    await seedLoan();
    await seedCa01();
    const cases: Json[] = [
      { amountCents: 1000, discountCents: 100 },
      { amountCents: 1000, discountReason: REASON },
      { amountCents: 1000, discountCents: 0, discountReason: REASON },
      { amountCents: 1000, discountCents: 100, discountReason: "   " },
      { amountCents: 1000, discountCents: 100, discountReason: "x".repeat(201) },
      { amountCents: 0, discountCents: 100, discountReason: REASON },
    ];
    for (const body of cases) {
      const res = await create(body);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_FAILED");
    }
  });

  it("D-12: the same Idempotency-Key with another discount or reason is 409; the same request returns the same payment", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const body = { amountCents: 390000, discountCents: 70000, discountReason: REASON };
    const first = await create(body, "chave-1");
    expect(first.status).toBe(201);
    const again = await create(body, "chave-1");
    expect(idOf(again)).toBe(idOf(first));
    const other = await create({ ...body, amountCents: 380000, discountCents: 80000 }, "chave-1");
    expect(other.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const reason = await create({ ...body, discountReason: "outro motivo" }, "chave-1");
    expect(reason.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const without = await create({ amountCents: 390000 }, "chave-1");
    expect(without.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("preview with a discount shows the split, the amount due and the ceiling; without it, zero", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const prev = await preview({ amountCents: 390000, discountCents: 70000 });
    expect(prev.status).toBe(200);
    expect(allocationPreviewResponse.safeParse(prev.body).success).toBe(true);
    expect(prev.body).toMatchObject({
      discountCents: 70000,
      totalDueCents: 460000,
      maxDiscountCents: 126666,
      paysOff: true,
      outstandingAfterCents: 70000,
    });
    expect((prev.body.discountAllocations as Json[]).map((d) => [d.installmentNumber, d.interestCents])).toEqual([
      [4, 6668],
      [5, 31667],
      [6, 31665],
    ]);
    const plain = await preview({ amountCents: 115000 });
    expect(plain.body).toMatchObject({ discountCents: 0, discountAllocations: [], totalDueCents: 460000 });
  });

  it("the payoff quote returns the ceiling (interest + late charges)", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    const quote = await admin.get(`/api/v1/loans/${LOAN}/payoff-quote?date=2027-02-01`);
    expect(quote.body).toMatchObject({ amountCents: 460000, interestCents: 126666, maxDiscountCents: 126666 });
  });

  it("the payments list and the pending queue show the discount", async () => {
    await seedLoan();
    await seedFirstTwoPaid(await seedCa01());
    await create({ amountCents: 390000, discountCents: 70000, discountReason: REASON });
    const list = (await admin.get("/api/v1/payments?status=PENDING_REVIEW")).body as { items: Json[] };
    expect(list.items[0]).toMatchObject({ discountCents: 70000, discountReason: REASON });
  });
});
