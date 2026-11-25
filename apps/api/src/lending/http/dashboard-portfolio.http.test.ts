import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";

import {
  dashboardPortfolioResponse,
  type DashboardPortfolioResponse,
  type DashboardTodayResponse,
} from "@pilla/schemas";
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
const ANA = uuid(1);
const CARLOS = uuid(2);
const ACCOUNT = uuid(3);
const USER = uuid(4);
let counter = 100;
const nextId = (): string => uuid(++counter);

// Hoje em Brasília: 2026-11-20.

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
  vi.setSystemTime(new Date("2026-11-20T15:00:00Z"));
  await client.query("delete from payments.payment_allocations");
  await client.query("delete from payments.payments");
  await client.query("delete from lending.installments");
  await client.query("delete from lending.loans");
  await client.query("delete from people.persons");
  await client.query("delete from treasury.accounts");
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone) values
     ($1, 'Ana Souza', '52998224725', '+5511987654321'),
     ($2, 'Carlos Moraes', '11144477735', '+5511987654302')`,
    [ANA, CARLOS],
  );
});
afterEach(() => {
  vi.useRealTimers();
});

type SeedLoan = { id: string; number: string; status?: string; personId?: string; graceDays?: number };

async function seedLoan(loan: SeedLoan): Promise<string> {
  const status = loan.status ?? "ACTIVE";
  const draft = status === "DRAFT";
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, $2, $3, 'INSTALLMENT', $4, 500000, 633, 5, 'MONTH', 1, '2026-09-20', '2026-08-15', $5, $6,
        250, 120, $7, 500)`,
    [
      loan.id,
      loan.number,
      loan.personId ?? ANA,
      status,
      draft ? null : "2026-08-20",
      draft ? null : ACCOUNT,
      loan.graceDays ?? 0,
    ],
  );
  return loan.id;
}

// Parcela de 1.200,00 (principal 1.000,00 e juros 200,00).
async function seedInstallment(loanId: string, number: number, dueDate: string): Promise<string> {
  const id = nextId();
  await client.query(
    `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
     values ($1, $2, $3, $4, 100000, 20000, 120000)`,
    [id, loanId, number, dueDate],
  );
  return id;
}

async function seedPayment(
  loanId: string,
  installmentId: string,
  amounts: { principal: number; interest: number },
  status = "CONFIRMED",
): Promise<void> {
  const paymentId = nextId();
  await client.query(
    `insert into payments.payments (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by)
     values ($1, $2, $3, $4, '2026-11-01', 1000, 'CASH', 'ADMIN', $5, $6)`,
    [paymentId, loanId, ANA, ACCOUNT, status, USER],
  );
  await client.query(
    `insert into payments.payment_allocations
       (id, payment_id, loan_id, installment_id, late_charges_cents, interest_cents, principal_cents)
     values ($1, $2, $3, $4, 0, $5, $6)`,
    [nextId(), paymentId, loanId, installmentId, amounts.interest, amounts.principal],
  );
}

async function portfolio(): Promise<{ status: number; body: DashboardPortfolioResponse }> {
  const res = await admin.get("/api/v1/dashboard/portfolio");
  return { status: res.status, body: res.body as DashboardPortfolioResponse };
}

async function todayBody(): Promise<DashboardTodayResponse> {
  const res = await admin.get("/api/v1/dashboard/today");
  return res.body as DashboardTodayResponse;
}

const A = uuid(11);
const B = uuid(12);
const C = uuid(13);
const D = uuid(14);
const E = uuid(15);

async function setStatusChangedAt(loanId: string, at: string): Promise<void> {
  await client.query("update lending.loans set status_changed_at = $2 where id = $1", [loanId, at]);
}

describe("GET /api/v1/dashboard/portfolio (E17-F02)", () => {
  it("A1: each active loan falls in exactly one standing; other statuses are ignored", async () => {
    await seedLoan({ id: A, number: "2026-0001", graceDays: 5 });
    await seedInstallment(A, 1, "2026-11-19");
    await seedLoan({ id: B, number: "2026-0002" });
    await seedInstallment(B, 1, "2026-12-10");
    await seedLoan({ id: C, number: "2026-0003" });
    const partial = await seedInstallment(C, 1, "2026-12-10");
    await seedPayment(C, partial, { principal: 50000, interest: 0 });
    await seedLoan({ id: D, number: "2026-0004", status: "DRAFT" });
    await seedInstallment(D, 1, "2026-11-01");
    await seedLoan({ id: E, number: "2026-0005", status: "CANCELLED" });
    await seedInstallment(E, 1, "2026-11-01");
    const { status, body } = await portfolio();
    expect(status).toBe(200);
    expect(dashboardPortfolioResponse.parse(body)).toEqual(body);
    expect(body.standing.overdue.count).toBe(1);
    expect(body.standing.current.count).toBe(1);
    expect(body.standing.partial.count).toBe(1);
    expect(body.standing.current.outstandingCents).toBe(120000);
    expect(body.standing.partial.outstandingCents).toBe(70000);
    expect(body.standing.overdue.outstandingCents).toBe(120000);
  });

  it("A2: delinquencyBps is overdue balance over total balance, rounded down", async () => {
    await seedLoan({ id: A, number: "2026-0001", graceDays: 5 });
    await seedInstallment(A, 1, "2026-11-19");
    await seedInstallment(A, 2, "2026-12-20");
    await seedLoan({ id: B, number: "2026-0002" });
    await seedInstallment(B, 1, "2026-12-10");
    const { body } = await portfolio();
    // Saldo em atraso 120000 de 360000 no total: 3333,33 bps.
    expect(body.delinquencyBps).toBe(3333);
  });

  it("A2: an empty portfolio has zero delinquency and zero everything", async () => {
    const { status, body } = await portfolio();
    expect(status).toBe(200);
    expect(body.delinquencyBps).toBe(0);
    expect(body.averageDaysOverdue).toBe(0);
    expect(body.standing.current).toEqual({ count: 0, outstandingCents: 0 });
    expect(body.paidOffThisMonth.count).toBe(0);
    expect(body.endingSoon).toEqual({ count: 0, days: 30 });
  });

  it("A1: an ACTIVE loan without installments counts as current with zero balance", async () => {
    await seedLoan({ id: nextId(), number: "2026-0099" });
    const { status, body } = await portfolio();
    expect(status).toBe(200);
    expect(body.standing.current).toEqual({ count: 1, outstandingCents: 0 });
    expect(body.delinquencyBps).toBe(0);
  });

  it("A3: averageDaysOverdue averages overdue installments, rounded down; none overdue is 0", async () => {
    await seedLoan({ id: B, number: "2026-0002" });
    await seedInstallment(B, 1, "2026-12-10");
    expect((await portfolio()).body.averageDaysOverdue).toBe(0);
    await seedLoan({ id: A, number: "2026-0001", graceDays: 5 });
    await seedInstallment(A, 1, "2026-11-19");
    await seedInstallment(A, 2, "2026-11-16");
    // 1 dia e 4 dias: média 2,5, para baixo 2.
    expect((await portfolio()).body.averageDaysOverdue).toBe(2);
  });

  it("A4: paidOffThisMonth counts loans paid off in the current month in Brasília", async () => {
    await seedLoan({ id: A, number: "2026-0001", status: "PAID_OFF" });
    await seedLoan({ id: B, number: "2026-0002", status: "PAID_OFF" });
    await seedLoan({ id: C, number: "2026-0003", status: "PAID_OFF" });
    await seedLoan({ id: D, number: "2026-0004", status: "PAID_OFF" });
    await setStatusChangedAt(A, "2026-11-05T12:00:00Z");
    await setStatusChangedAt(B, "2026-10-31T12:00:00Z");
    // 02:00Z do dia 1 ainda é outubro em Brasília; 03:00Z já é novembro.
    await setStatusChangedAt(C, "2026-11-01T02:00:00Z");
    await setStatusChangedAt(D, "2026-11-01T03:00:00Z");
    expect((await portfolio()).body.paidOffThisMonth.count).toBe(2);
  });

  it("A5: endingSoon counts only active loans whose last installment is due within 30 days", async () => {
    await seedLoan({ id: A, number: "2026-0001" });
    await seedInstallment(A, 1, "2026-12-20");
    await seedLoan({ id: B, number: "2026-0002" });
    await seedInstallment(B, 1, "2027-02-10");
    await seedLoan({ id: C, number: "2026-0003", status: "PAID_OFF" });
    await seedInstallment(C, 1, "2026-12-10");
    await seedLoan({ id: D, number: "2026-0004", status: "CANCELLED" });
    await seedInstallment(D, 1, "2026-12-10");
    const { body } = await portfolio();
    expect(body.endingSoon).toEqual({ count: 1, days: 30 });
  });

  it("A6: the call writes no row in any table", async () => {
    await seedLoan({ id: A, number: "2026-0001" });
    await seedInstallment(A, 1, "2026-11-10");
    const tables = ["lending.loans", "lending.installments", "payments.payments", "payments.payment_allocations"];
    const counts = async (): Promise<number[]> => {
      const result: number[] = [];
      for (const table of tables) {
        const rows = await client.query<{ n: number }>(`select count(*)::int as n from ${table}`);
        result.push(rows.rows[0]?.n ?? -1);
      }
      return result;
    };
    const before = await counts();
    const first = await portfolio();
    const second = await portfolio();
    expect(first.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await counts()).toEqual(before);
  });

  it("risk: overdue loans match /dashboard/today, grace period included", async () => {
    await seedLoan({ id: A, number: "2026-0001", graceDays: 0 });
    await seedInstallment(A, 1, "2026-11-18");
    await seedLoan({ id: B, number: "2026-0002", graceDays: 5 });
    await seedInstallment(B, 1, "2026-11-19");
    await seedLoan({ id: C, number: "2026-0003" });
    await seedInstallment(C, 1, "2026-11-20");
    const todayLoans = new Set((await todayBody()).overdue.items.map((item) => item.loanId));
    const { body } = await portfolio();
    expect(body.standing.overdue.count).toBe(todayLoans.size);
    expect(body.standing.overdue.count).toBe(2);
  });
});
