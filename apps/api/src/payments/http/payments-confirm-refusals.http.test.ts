import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(3);
const USER = uuid(4);
const LOAN = uuid(11);
const SUCCESSOR = uuid(12);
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
  admin = await loginAsAdmin(baseUrl, client);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // Hoje em Brasília: 2026-11-20.
  vi.setSystemTime(new Date("2026-11-20T15:00:00Z"));
  await client.query("delete from treasury.ledger_entries");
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

async function seedLoan(id: string, number: string, status: string, origin: string | null = null): Promise<void> {
  const settled = status === "DRAFT" || status === "CANCELLED";
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        origin_loan_id, origin_type, late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents,
        status_changed_at)
     values ($1, $2, $3, 'INSTALLMENT', $4, 500000, 633, 5, 'MONTH', 1, '2026-09-20', '2026-08-15',
        $5, $6, $7, $8, 250, 120, 0, 500, '2026-08-20T12:00:00Z')`,
    [
      id,
      number,
      PERSON,
      status,
      settled ? null : "2026-08-20",
      settled ? null : ACCOUNT,
      origin,
      origin ? "RENEWAL" : null,
    ],
  );
}

// Cinco parcelas de 1.200,00; saldo de 6.135,00 em 20/11.
async function seedSchedule(): Promise<void> {
  const dueDates = ["2026-09-20", "2026-10-20", "2026-11-19", "2026-11-20", "2026-12-20"];
  for (const [index, dueDate] of dueDates.entries()) {
    await client.query(
      `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
       values ($1, $2, $3, $4, 100000, 20000, 120000)`,
      [nextId(), LOAN, index + 1, dueDate],
    );
  }
}

type Seeded = { readonly status?: string; readonly paidAt?: string; readonly version?: number };

async function seedPayment(amountCents: number, seeded: Seeded = {}): Promise<string> {
  const id = nextId();
  await client.query(
    `insert into payments.payments
       (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, version)
     values ($1, $2, $3, $4, $5, $6, 'PIX', 'ADMIN', $7, $8, $9)`,
    [
      id,
      LOAN,
      PERSON,
      ACCOUNT,
      seeded.paidAt ?? "2026-11-20",
      amountCents,
      seeded.status ?? "PENDING_REVIEW",
      USER,
      seeded.version ?? 1,
    ],
  );
  return id;
}

type Body = { code?: string };
type Result = { status: number; body: Body };

async function confirm(id: string, version: string | number | null = 1): Promise<Result> {
  const call = admin.post(`/api/v1/payments/${id}/confirm`);
  const res = await (version === null ? call : call.set("If-Match", String(version))).send({});
  return { status: res.status, body: res.body as Body };
}

// Tudo que a confirmação poderia tocar: pagamentos, alocações, parcelas, contratos, contas, livro-caixa, auditoria e outbox.
const TABLES = [
  "payments.payments",
  "payments.payment_allocations",
  "lending.installments",
  "lending.loans",
  "treasury.accounts",
  "treasury.ledger_entries",
  "core.audit_log",
  "core.outbox",
] as const;

type Snapshot = Record<string, unknown[]>;

async function snapshot(): Promise<Snapshot> {
  const state: Snapshot = {};
  for (const table of TABLES) {
    const result = await client.query<Record<string, unknown>>(`select * from ${table} order by id`);
    state[table] = result.rows;
  }
  return state;
}

// Uma linha de caixa já existente, para o saldo do livro-caixa ter o que mudar.
async function seedLedger(): Promise<void> {
  await client.query(
    `insert into treasury.ledger_entries (id, account_id, type, amount_cents, component, source_type, source_id, entry_date, created_by)
     values ($1, $2, 'DISBURSEMENT', -500000, 'PRINCIPAL', 'LOAN', $3, '2026-08-20', $4)`,
    [nextId(), ACCOUNT, LOAN, USER],
  );
}

// A20: mede o estado inteiro antes e depois, e exige que só a resposta de erro tenha mudado.
async function expectNothingWritten(call: () => Promise<Result>): Promise<Result> {
  const before = await snapshot();
  const result = await call();
  expect(await snapshot()).toEqual(before);
  return result;
}

async function seedActive(amountCents = 126000, seeded: Seeded = {}): Promise<string> {
  await seedLoan(LOAN, "2026-0001", "ACTIVE");
  await seedSchedule();
  await seedLedger();
  return seedPayment(amountCents, seeded);
}

describe("POST /api/v1/payments/{id}/confirm: no refusal writes anything (E11-F03, A20)", () => {
  it("A20: sanity check, a successful confirmation does change the snapshot", async () => {
    const id = await seedActive();
    const before = await snapshot();
    expect((await confirm(id)).status).toBe(200);
    const after = await snapshot();
    expect(after["payments.payments"]).not.toEqual(before["payments.payments"]);
    expect(after["payments.payment_allocations"]).toHaveLength(1);
    expect(after["core.audit_log"]).toHaveLength(1);
    expect(after["core.outbox"]?.length).toBeGreaterThan(0);
  });

  for (const state of ["CONFIRMED", "REVERSED", "REJECTED"]) {
    it(`A20: a ${state} payment answers 409 PAYMENT_NOT_PENDING and nothing is written`, async () => {
      const id = await seedActive(126000, { status: state });
      const { status, body } = await expectNothingWritten(() => confirm(id));
      expect(status).toBe(409);
      expect(body.code).toBe("PAYMENT_NOT_PENDING");
    });
  }

  for (const version of [2, "abc", null]) {
    it(`A20: If-Match ${String(version)} answers 409 VERSION_CONFLICT and nothing is written`, async () => {
      const id = await seedActive();
      const { status, body } = await expectNothingWritten(() => confirm(id, version));
      expect(status).toBe(409);
      expect(body.code).toBe("VERSION_CONFLICT");
    });
  }

  it("A20: an unknown payment answers 404 NOT_FOUND and nothing is written", async () => {
    await seedActive();
    const { status, body } = await expectNothingWritten(() => confirm(uuid(999)));
    expect(status).toBe(404);
    expect(body.code).toBe("NOT_FOUND");
  });

  it("A20: an id that is not a UUID answers 400 VALIDATION_FAILED and nothing is written", async () => {
    await seedActive();
    const { status, body } = await expectNothingWritten(() => confirm("x"));
    expect(status).toBe(400);
    expect(body.code).toBe("VALIDATION_FAILED");
  });

  it("A20: a body with any key answers 400 VALIDATION_FAILED and nothing is written", async () => {
    const id = await seedActive();
    const before = await snapshot();
    const res = await admin.post(`/api/v1/payments/${id}/confirm`).set("If-Match", "1").send({ amountCents: 1 });
    expect(res.status).toBe(400);
    expect((res.body as Body).code).toBe("VALIDATION_FAILED");
    expect(await snapshot()).toEqual(before);
  });

  it("A20: a payment of a DRAFT loan answers 409 LOAN_NOT_ACTIVE and nothing is written", async () => {
    await seedLoan(LOAN, "2026-0001", "DRAFT");
    await seedLedger();
    const id = await seedPayment(126000);
    const { status, body } = await expectNothingWritten(() => confirm(id));
    expect(status).toBe(409);
    expect(body.code).toBe("LOAN_NOT_ACTIVE");
  });

  it("A20: an amount above the balance answers 422 PAYMENT_EXCEEDS_BALANCE and nothing is written", async () => {
    const first = await seedActive(400000);
    const second = await seedPayment(400000);
    expect((await confirm(first)).status).toBe(200);
    const { status, body } = await expectNothingWritten(() => confirm(second));
    expect(status).toBe(422);
    expect(body.code).toBe("PAYMENT_EXCEEDS_BALANCE");
  });

  for (const closed of ["PAID_OFF", "RENEWED", "RENEGOTIATED"]) {
    it(`A20: a ${closed} loan answers 422 LOAN_CLOSED_FOR_PAYMENTS and nothing is written`, async () => {
      await seedLoan(LOAN, "2026-0001", closed);
      if (closed !== "PAID_OFF") await seedLoan(SUCCESSOR, "2026-0002", "DRAFT", LOAN);
      await seedSchedule();
      await seedLedger();
      const id = await seedPayment(126000);
      const { status, body } = await expectNothingWritten(() => confirm(id));
      expect(status).toBe(422);
      expect(body.code).toBe("LOAN_CLOSED_FOR_PAYMENTS");
    });
  }

  it("A20: paidAt before the disbursement answers 400 VALIDATION_FAILED and nothing is written", async () => {
    const id = await seedActive(126000, { paidAt: "2026-08-10" });
    const { status, body } = await expectNothingWritten(() => confirm(id));
    expect(status).toBe(400);
    expect(body.code).toBe("VALIDATION_FAILED");
  });

  it("A20: a paidAt in the future answers 400 VALIDATION_FAILED and nothing is written", async () => {
    const id = await seedActive(126000, { paidAt: "2026-11-25" });
    const { status, body } = await expectNothingWritten(() => confirm(id));
    expect(status).toBe(400);
    expect(body.code).toBe("VALIDATION_FAILED");
  });
});
