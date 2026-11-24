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
import * as paymentRepository from "../infra/payment-repository";

const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
  accessHashKey: "chave-de-teste-do-hash-com-mais-de-32-caracteres",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(3);
const INACTIVE_ACCOUNT = uuid(5);
const USER = uuid(4);
const LOAN = uuid(11);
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
  await client.query(
    "insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true), ($2, 'Conta inativa', false)",
    [ACCOUNT, INACTIVE_ACCOUNT],
  );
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
        origin_loan_id, origin_type, late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, $2, $3, 'INSTALLMENT', $4, 500000, 633, 5, 'MONTH', 1, '2026-09-20', '2026-08-15',
        $5, $6, $7, $8, 250, 120, 0, 500)`,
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

// Cinco parcelas de 1.200,00 (principal 1.000,00 e juros 200,00): saldo de 6.135,00 em 20/11 (multa e mora até lá).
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

async function seedPaymentWithKey(key: string, amountCents = 100000): Promise<string> {
  const id = nextId();
  await client.query(
    `insert into payments.payments
       (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, idempotency_key)
     values ($1, $2, $3, $4, '2026-11-20', $7, 'PIX', 'ADMIN', 'PENDING_REVIEW', $5, $6)`,
    [id, LOAN, PERSON, ACCOUNT, USER, key, amountCents],
  );
  return id;
}

type Body = {
  id?: string;
  loanId?: string;
  loanNumber?: string;
  personId?: string;
  personName?: string;
  accountId?: string;
  paidAt?: string;
  amountCents?: number;
  method?: string;
  status?: string;
  isRecovery?: boolean;
  confirmedAt?: string | null;
  reversedAt?: string | null;
  version?: number;
  reversalReason?: string | null;
  loanStatus?: string;
  allocations?: unknown[];
  outstandingCents?: number;
  code?: string;
  successorLoanId?: string;
  errors?: { field: string }[];
};
type Result = { status: number; body: Body };

function payload(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { loanId: LOAN, accountId: ACCOUNT, paidAt: "2026-11-20", amountCents: 100000, method: "PIX", ...fields };
}

async function register(fields: Record<string, unknown> = {}, key?: string): Promise<Result> {
  const call = admin.post("/api/v1/payments");
  const res = await (key === undefined ? call : call.set("Idempotency-Key", key)).send(payload(fields));
  return { status: res.status, body: res.body as Body };
}

async function countRows(): Promise<Record<string, number>> {
  const tables = ["payments.payments", "core.audit_log"];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const result = await client.query<{ n: string }>(`select count(*)::text as n from ${table}`);
    counts[table] = Number(result.rows[0]?.n);
  }
  return counts;
}

const OTHER_LOAN = uuid(13);

describe("POST /api/v1/payments: Idempotency-Key reaproveitada com outro pedido", () => {
  const variants: [string, () => Record<string, unknown>][] = [
    ["amountCents", () => ({ amountCents: 100001 })],
    ["paidAt", () => ({ paidAt: "2026-11-19" })],
    ["method", () => ({ method: "CASH" })],
    ["accountId", () => ({ accountId: INACTIVE_ACCOUNT })],
    ["loanId", () => ({ loanId: OTHER_LOAN })],
  ];

  it.each(variants)("answers 409 IDEMPOTENCY_KEY_REUSED when %s differs and writes nothing", async (_name, fields) => {
    await seedLoan(LOAN, "2026-0001", "ACTIVE");
    await seedLoan(OTHER_LOAN, "2026-0002", "ACTIVE");
    await seedSchedule();
    const first = await register({}, "chave-x");
    expect(first.status).toBe(201);
    const before = await countRows();
    const second = await register(fields(), "chave-x");
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(await countRows()).toEqual(before);
  });

  it("a lost race on the key with a different request answers 409 and keeps the stored payment", async () => {
    await seedLoan(LOAN, "2026-0001", "ACTIVE");
    await seedSchedule();
    await seedPaymentWithKey("chave-y", 5000);
    vi.spyOn(paymentRepository, "findPaymentByIdempotencyKey").mockResolvedValueOnce(null);
    const { status, body } = await register({}, "chave-y");
    expect(status).toBe(409);
    expect(body.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const counts = await countRows();
    expect(counts["payments.payments"]).toBe(1);
    expect(counts["core.audit_log"]).toBe(0);
  });

  it("an identical replay still answers 201 with the same payment", async () => {
    await seedLoan(LOAN, "2026-0001", "ACTIVE");
    await seedSchedule();
    const first = await register({}, "chave-z");
    const second = await register({}, "chave-z");
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
  });
});
