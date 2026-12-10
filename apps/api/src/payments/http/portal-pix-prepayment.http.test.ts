import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionIdOf } from "../../access/domain/session-token";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { loginAsAdmin, type AdminAgent } from "../../core/http/test-admin-agent";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import * as openEndedView from "../../lending/application/open-ended-view";

// Reforço no Pix do portal (RFC-006 §3.14, ADR-0018, ADR-0023 item 7): faixa do dia, valor do cliente e aviso
// que grava um pagamento de kind PREPAYMENT. Hoje em Brasília: 2026-11-14 (relógio falso só em Date).
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const ANA = uuid(1);
const ACCOUNT = uuid(3);
const RECEIVER = uuid(5);
const TOKEN_ANA = "a".repeat(43);
const NOW = new Date("2026-11-14T15:00:00Z");
const TODAY = "2026-11-14";
const PIX_KEY = "chave-pix-do-sistema-secreta";

let client: PGlite;
let app: INestApplication;
let baseUrl: string;
let admin: AdminAgent;
let loanId: string;
let counter = 1000;
const nextId = (): string => uuid(++counter);

// R$ 5.000,00 a 10% a.m., parcela fixa R$ 600,00: juros do 1º mês R$ 500,00 e quitação do dia R$ 5.500,00.
const loanBody = {
  personId: ANA,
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

type Res = { status: number; body: Record<string, unknown> };
const asAna = (): string => `pilla_portal=${TOKEN_ANA}`;
async function call(method: "get" | "post", path: string, body?: object): Promise<Res> {
  const req = request(baseUrl)[method](`/api/v1/portal${path}`).set("Cookie", asAna());
  const res = await (body === undefined ? req : req.send(body));
  return { status: res.status, body: res.body as Record<string, unknown> };
}
const options = (): Promise<Res> => call("get", `/loans/${loanId}/pix`);
const charge = (option: string, amountCents?: number): Promise<Res> =>
  call("post", `/loans/${loanId}/pix-charges`, {
    option,
    ...(amountCents === undefined ? {} : { amountCents }),
  });
const notify = (id: string): Promise<Res> => call("post", `/pix-charges/${id}/notify`);
const idOf = (res: Res): string => String(res.body["id"]);

async function seedSession(): Promise<void> {
  await client.query(
    `insert into access.sessions (id, role, person_id, created_at, expires_at, last_seen_at, ip)
     values ($1, 'CLIENT', $2, $3, $4, $3, '203.0.113.5')`,
    [sessionIdOf(TOKEN_ANA), ANA, NOW, new Date(NOW.getTime() + 2 * 3_600_000)],
  );
}

async function one<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query<T>(sql, params);
  const row = result.rows[0];
  if (row === undefined) throw new Error(`no row for: ${sql}`);
  return row;
}

async function count(table: string): Promise<number> {
  return Number((await one<{ n: string }>(`select count(*)::text as n from ${table}`)).n);
}

async function activeLoan(): Promise<string> {
  const draft = await admin.post("/api/v1/loans").send(loanBody);
  expect(draft.status).toBe(201);
  const id = (draft.body as { id: string }).id;
  const activated = await admin
    .post(`/api/v1/loans/${id}/activate`)
    .set("If-Match", String((draft.body as { version: number }).version))
    .send({ disbursedAt: TODAY, accountId: ACCOUNT });
  expect(activated.status).toBe(200);
  return id;
}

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
  vi.setSystemTime(NOW);
  for (const table of [
    "payments.pix_charges",
    "payments.payment_allocations",
    "payments.payments",
    "lending.installments",
    "lending.loans",
    "access.portal_access",
    "treasury.accounts",
    "payments.pix_receiver",
    "people.pix_keys",
    "people.persons",
    "core.outbox",
    "core.audit_log",
  ]) {
    await client.query(`delete from ${table}`);
  }
  await client.query("delete from access.sessions where role = 'CLIENT'");
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')`,
    [ANA],
  );
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta', true)", [ACCOUNT]);
  await client.query(
    `insert into payments.pix_receiver (id, key_type, key_value, receiver_name, city, updated_by)
     select $1, 'RANDOM', $2, 'José Credor', 'São Paulo', id from access.admin_users limit 1`,
    [RECEIVER, PIX_KEY],
  );
  await client.query(
    `insert into access.portal_access (person_id, enabled, enabled_at, enabled_by)
     select $1, true, $2, id from access.admin_users limit 1`,
    [ANA, NOW],
  );
  const terms = await client.query("select 1 from lending.default_terms limit 1");
  if (terms.rows.length === 0) {
    await client.query(
      `insert into lending.default_terms (id, late_fee_bps, late_interest_monthly_bps, grace_period_days,
         suggested_monthly_rate_bps, rounding_step_cents, effective_from, created_by)
       values ($1, 200, 100, 0, 1000, 500, now(), $2)`,
      [nextId(), ANA],
    );
  }
  await seedSession();
  loanId = await activeLoan();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("E18/RFC-006: prepayment on the portal Pix", () => {
  it("lists the reinforcement range from one cent to today's payoff", async () => {
    const res = await options();
    expect(res.status).toBe(200);
    expect(res.body["prepayment"]).toEqual({ minCents: 1, maxCents: 550000 });
    const list = res.body["options"] as { option: string; amountCents: number }[];
    expect(list.map((item) => item.option)).toContain("NEXT_INSTALLMENT");
    expect(JSON.stringify(res.body)).not.toContain(PIX_KEY);
  });

  it("charges exactly the amount the person asked for", async () => {
    const res = await charge("PREPAYMENT", 100000);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ option: "PREPAYMENT", amountCents: 100000, chargeDate: TODAY });
    expect(String(res.body["brCode"])).toContain(PIX_KEY);
    const stored = await one<{ amount_cents: number; option: string }>(
      "select amount_cents, option from payments.pix_charges",
    );
    expect(stored).toEqual({ amount_cents: 100000, option: "PREPAYMENT" });
  });

  it.each([0, 550001])("answers 422 PREPAYMENT_AMOUNT_OUT_OF_RANGE for %i cents", async (amountCents) => {
    const res = await charge("PREPAYMENT", amountCents);
    expect(res.status).toBe(422);
    expect(res.body["code"]).toBe("PREPAYMENT_AMOUNT_OUT_OF_RANGE");
    expect(await count("payments.pix_charges")).toBe(0);
  });

  it("answers 400 for a prepayment without an amount", async () => {
    expect((await charge("PREPAYMENT")).status).toBe(400);
  });

  it("answers 400 for another option carrying an amount", async () => {
    const res = await call("post", `/loans/${loanId}/pix-charges`, { option: "NEXT_INSTALLMENT", amountCents: 1 });
    expect(res.status).toBe(400);
  });

  it("notifies the prepayment as a PENDING_REVIEW payment of kind PREPAYMENT", async () => {
    const made = await charge("PREPAYMENT", 100000);
    const res = await notify(idOf(made));
    expect(res.status).toBe(200);
    expect(res.body["status"]).toBe("PENDING_REVIEW");
    const payment = await one<Record<string, unknown>>("select * from payments.payments");
    expect(payment).toMatchObject({
      id: res.body["paymentId"],
      loan_id: loanId,
      person_id: ANA,
      account_id: ACCOUNT,
      amount_cents: 100000,
      method: "PIX",
      channel: "PORTAL",
      kind: "PREPAYMENT",
      status: "PENDING_REVIEW",
    });
    expect(await count("payments.payment_allocations")).toBe(0);
  });
});

describe("RFC-006 §3.14: open-ended loan on the portal", () => {
  const quote = (id: string, amountCents: number): Promise<Res> =>
    call("get", `/loans/${id}/prepayment-quote?amountCents=${String(amountCents)}`);

  it("lists the loan and shows the openEnded block without technical fields", async () => {
    const list = await call("get", "/loans");
    expect(list.status).toBe(200);
    expect((list.body["items"] as { id: string }[]).map((item) => item.id)).toEqual([loanId]);
    const detail = await call("get", `/loans/${loanId}`);
    expect(detail.status).toBe(200);
    expect(detail.body["openEnded"]).toMatchObject({
      fixedInstallmentCents: 60000,
      interestBase: "CURRENT_BALANCE",
      unscheduledPrincipalCents: 490000,
      nextInterestCents: 50000,
      nextAmortizationCents: 10000,
      prepayments: [],
    });
  });

  it("shows the base B and no openEnded block once the loan is not ACTIVE", async () => {
    await client.query("update lending.loans set interest_base = 'BASE_DEBT' where id = $1", [loanId]);
    const active = await call("get", `/loans/${loanId}`);
    expect(active.body["openEnded"]).toMatchObject({ interestBase: "BASE_DEBT" });
    await client.query("update lending.loans set status = 'PAID_OFF' where id = $1", [loanId]);
    expect((await call("get", `/loans/${loanId}`)).body["openEnded"]).toBeNull();
    const refused = await quote(loanId, 100);
    expect(refused.status).toBe(422);
    expect(refused.body["code"]).toBe("PREPAYMENT_NOT_ALLOWED");
  });

  it("simulates a prepayment for today, without shortcuts", async () => {
    const res = await quote(loanId, 100000);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      amountCents: 100000,
      date: TODAY,
      toInstallmentsCents: 0,
      prepaymentPrincipalCents: 100000,
    });
    expect(res.body["shortcuts"]).toBeUndefined();
  });

  it("answers 422 PREPAYMENT_AMOUNT_OUT_OF_RANGE above the payoff", async () => {
    const res = await quote(loanId, 550001);
    expect(res.status).toBe(422);
    expect(res.body["code"]).toBe("PREPAYMENT_AMOUNT_OUT_OF_RANGE");
  });

  it("answers 404 for an unknown or malformed id, and 422 for a loan that is not open-ended", async () => {
    expect((await quote(nextId(), 100)).status).toBe(404);
    expect((await quote("not-a-uuid", 100)).status).toBe(404);
    const draft = await admin.post("/api/v1/loans").send({
      ...loanBody,
      type: "INSTALLMENT",
      installmentCount: 2,
      fixedInstallmentCents: undefined,
      interestBase: undefined,
    });
    const body = draft.body as { id: string; version: number };
    await admin
      .post(`/api/v1/loans/${body.id}/activate`)
      .set("If-Match", String(body.version))
      .send({ disbursedAt: TODAY, accountId: ACCOUNT });
    const refused = await quote(body.id, 100);
    expect(refused.status).toBe(422);
    expect(refused.body["code"]).toBe("PREPAYMENT_NOT_ALLOWED");
  });

  it("lists the confirmed prepayments with the interest before and after", async () => {
    const created = await admin
      .post("/api/v1/payments")
      .send({ loanId, accountId: ACCOUNT, method: "PIX", amountCents: 100000, paidAt: TODAY, kind: "PREPAYMENT" });
    const payment = created.body as { id: string; version: number };
    const confirmed = await admin
      .post(`/api/v1/payments/${payment.id}/confirm`)
      .set("If-Match", String(payment.version))
      .send({});
    expect(confirmed.status).toBe(200);
    const detail = await call("get", `/loans/${loanId}`);
    expect((detail.body["openEnded"] as { prepayments: unknown[] }).prepayments).toEqual([
      { paidAt: TODAY, amountCents: 100000, interestBeforeCents: 50000, interestAfterCents: 40000 },
    ]);
  });

  it("quotes a loan with no installment written yet", async () => {
    await client.query("delete from lending.installments where loan_id = $1", [loanId]);
    const res = await quote(loanId, 100000);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ toInstallmentsCents: 0, prepaymentPrincipalCents: 100000 });
  });

  it("an unexpected failure of the quote is not disguised as a business error", async () => {
    const spy = vi.spyOn(openEndedView, "portalPrepaymentQuoteOf").mockImplementation(() => {
      throw new Error("boom");
    });
    const res = await quote(loanId, 100);
    spy.mockRestore();
    expect(res.status).toBe(500);
  });
});
