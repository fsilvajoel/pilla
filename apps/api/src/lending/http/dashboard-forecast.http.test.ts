import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { dashboardForecastResponse, type DashboardForecastResponse } from "@pilla/schemas";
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
const TODAY = "2026-11-20";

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

type SeedLoan = { id: string; number: string; status?: string };

async function seedLoan(loan: SeedLoan): Promise<string> {
  const status = loan.status ?? "ACTIVE";
  const draft = status === "DRAFT";
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, $2, $3, 'INSTALLMENT', $4, 500000, 633, 5, 'MONTH', 1, '2026-09-20', '2026-08-15', $5, $6,
        250, 120, 0, 500)`,
    [loan.id, loan.number, ANA, status, draft ? null : "2026-08-20", draft ? null : ACCOUNT],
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
  installmentId: string | null,
  amountCents: number,
  status: string,
  paidAt: string,
): Promise<void> {
  const paymentId = nextId();
  await client.query(
    `insert into payments.payments (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by)
     values ($1, $2, $3, $4, $5, $6, 'CASH', 'ADMIN', $7, $8)`,
    [paymentId, loanId, ANA, ACCOUNT, paidAt, amountCents, status, USER],
  );
  if (installmentId === null || status !== "CONFIRMED") return;
  await client.query(
    `insert into payments.payment_allocations
       (id, payment_id, loan_id, installment_id, late_charges_cents, interest_cents, principal_cents)
     values ($1, $2, $3, $4, 0, 0, $5)`,
    [nextId(), paymentId, loanId, installmentId, amountCents],
  );
}

async function forecast(query = ""): Promise<{ status: number; body: DashboardForecastResponse }> {
  const res = await admin.get(`/api/v1/dashboard/forecast${query}`);
  return { status: res.status, body: res.body as DashboardForecastResponse };
}

const dayOf = (body: DashboardForecastResponse, date: string) => body.days.find((day) => day.date === date);

describe("GET /api/v1/dashboard/forecast (E17-F01, A1 to A6)", () => {
  it("A1: without days returns 14 consecutive days from today, all present with zero", async () => {
    const { status, body } = await forecast();
    expect(status).toBe(200);
    expect(dashboardForecastResponse.safeParse(body).success).toBe(true);
    expect(body.from).toBe(TODAY);
    expect(body.to).toBe("2026-12-03");
    expect(body.days).toHaveLength(14);
    expect(body.days[0]?.date).toBe(TODAY);
    expect(body.days.every((day) => day.expectedCents === 0 && day.receivedCents === 0)).toBe(true);
  });

  it("A1 (timezone): at 23h in Brasilia the first day is still the Brasilia date", async () => {
    vi.setSystemTime(new Date("2026-11-21T02:00:00Z"));
    const { body } = await forecast("?days=7");
    expect(body.from).toBe(TODAY);
    expect(body.to).toBe("2026-11-26");
    await seedLoan({ id: uuid(11), number: "2026-0001" });
    await seedInstallment(uuid(11), 1, "2026-11-20");
    expect(dayOf((await forecast("?days=7")).body, "2026-11-20")?.expectedCents).toBe(120000);
  });

  it("A2: partial installments count only what is left; paid ones and overdue ones do not enter", async () => {
    const loan = await seedLoan({ id: uuid(11), number: "2026-0001" });
    const partial = await seedInstallment(loan, 1, "2026-11-22");
    await seedPayment(loan, partial, 40000, "CONFIRMED", "2026-11-10");
    const paid = await seedInstallment(loan, 2, "2026-11-25");
    await seedPayment(loan, paid, 120000, "CONFIRMED", "2026-11-10");
    await seedInstallment(loan, 3, "2026-11-19");
    await seedInstallment(loan, 4, "2026-11-25");
    const { body } = await forecast();
    expect(dayOf(body, "2026-11-22")?.expectedCents).toBe(80000);
    expect(dayOf(body, "2026-11-25")?.expectedCents).toBe(120000);
    expect(body.totals.expectedCents).toBe(200000);
  });

  it("A3: cancelled, paid off and draft contracts do not enter", async () => {
    await seedLoan({ id: uuid(11), number: "2026-0001", status: "ACTIVE" });
    await seedInstallment(uuid(11), 1, "2026-11-22");
    for (const [n, status] of [
      [12, "CANCELLED"],
      [13, "PAID_OFF"],
      [14, "DRAFT"],
    ] as const) {
      await seedLoan({ id: uuid(n), number: `2026-00${String(n)}`, status });
      await seedInstallment(uuid(n), 1, "2026-11-22");
    }
    const { body } = await forecast();
    expect(dayOf(body, "2026-11-22")?.expectedCents).toBe(120000);
  });

  it("A4: receivedCents counts only CONFIRMED payments by paid date", async () => {
    const loan = await seedLoan({ id: uuid(11), number: "2026-0001" });
    await seedPayment(loan, null, 5000, "CONFIRMED", TODAY);
    await seedPayment(loan, null, 700, "CONFIRMED", TODAY);
    await seedPayment(loan, null, 9000, "PENDING_REVIEW", TODAY);
    await seedPayment(loan, null, 8000, "REJECTED", TODAY);
    await seedPayment(loan, null, 6000, "REVERSED", TODAY);
    await seedPayment(loan, null, 4000, "CONFIRMED", "2026-11-19");
    const { body } = await forecast();
    expect(dayOf(body, TODAY)?.receivedCents).toBe(5700);
    expect(body.totals.receivedCents).toBe(5700);
    expect(dayOf(body, "2026-11-21")?.receivedCents).toBe(0);
  });

  it("A4 (scope): late charges are not part of the expected amount", async () => {
    const loan = await seedLoan({ id: uuid(11), number: "2026-0001" });
    await seedInstallment(loan, 1, "2026-11-10");
    const { body } = await forecast();
    expect(body.totals.expectedCents).toBe(0);
  });

  it("A5: totals equal the sum of the days for days=31", async () => {
    const loan = await seedLoan({ id: uuid(11), number: "2026-0001" });
    await seedInstallment(loan, 1, "2026-11-20");
    await seedInstallment(loan, 2, "2026-12-20");
    await seedInstallment(loan, 3, "2026-12-21");
    await seedPayment(loan, null, 1500, "CONFIRMED", TODAY);
    const { body } = await forecast("?days=31");
    expect(body.days).toHaveLength(31);
    expect(body.to).toBe("2026-12-20");
    expect(body.totals.expectedCents).toBe(240000);
    expect(body.totals.expectedCents).toBe(body.days.reduce((sum, day) => sum + day.expectedCents, 0));
    expect(body.totals.receivedCents).toBe(1500);
  });

  it("A6: days outside 7..31 or not an integer answer 400 VALIDATION_FAILED as problem+json", async () => {
    for (const days of ["6", "32", "7.5", "abc", ""]) {
      const res = await admin.get(`/api/v1/dashboard/forecast?days=${days}`);
      expect(res.status, days).toBe(400);
      expect(res.headers["content-type"]).toContain("application/problem+json");
      expect((res.body as { code: string }).code).toBe("VALIDATION_FAILED");
    }
  });

  it("A6: without an admin session the route is refused", async () => {
    const res = await request(baseUrl).get("/api/v1/dashboard/forecast");
    expect([401, 403]).toContain(res.status);
  });
});
