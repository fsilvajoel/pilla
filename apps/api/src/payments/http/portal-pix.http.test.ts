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

// Cobrança Pix do portal (E18-F03, ADR-0018, RF-65, RF-66): opções, geração, aviso, limites e isolamento.
// Hoje em Brasília: 2026-11-20 (relógio falso só em Date).
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const ANA = uuid(1);
const BETO = uuid(2);
const ACCOUNT = uuid(3);
const RECEIVER = uuid(5);
const PERSON_KEY = uuid(6);
const LOAN = uuid(11);
const BETO_LOAN = uuid(12);
const UNKNOWN = uuid(99);
const TOKEN_ANA = "a".repeat(43);
const TOKEN_BETO = "b".repeat(43);
const NOW = new Date("2026-11-20T15:00:00Z");
const PIX_KEY = "chave-pix-do-sistema-secreta";
const TODAY = "2026-11-20";
const YESTERDAY = "2026-11-19";

let client: PGlite;
let app: INestApplication;
let baseUrl: string;
let admin: AdminAgent;
let counter = 1000;
const nextId = (): string => uuid(++counter);

type Res = { status: number; body: Record<string, unknown> };
const asAna = (): string => `pilla_portal=${TOKEN_ANA}`;
const asBeto = (): string => `pilla_portal=${TOKEN_BETO}`;
async function call(method: "get" | "post", path: string, cookie: string | null, body?: object): Promise<Res> {
  const req = request(baseUrl)[method](`/api/v1/portal${path}`);
  const withCookie = cookie === null ? req : req.set("Cookie", cookie);
  const res = await (body === undefined ? withCookie : withCookie.send(body));
  return { status: res.status, body: res.body as Record<string, unknown> };
}
const options = (loan = LOAN, cookie: string | null = asAna()): Promise<Res> =>
  call("get", `/loans/${loan}/pix`, cookie);
const charge = (option: string, loan = LOAN, cookie: string | null = asAna()): Promise<Res> =>
  call("post", `/loans/${loan}/pix-charges`, cookie, { option });
const notify = (id: string, cookie: string | null = asAna()): Promise<Res> =>
  call("post", `/pix-charges/${id}/notify`, cookie);
const idOf = (res: Res): string => String(res.body["id"]);

async function seedLoan(id: string, number: string, personId: string, status = "ACTIVE"): Promise<void> {
  const draft = status === "DRAFT";
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, $2, $3, 'INSTALLMENT', $4, 500000, 633, 5, 'MONTH', 1, '2026-09-20', '2026-08-15', $5, $6,
        250, 120, 0, 500)`,
    [id, number, personId, status, draft ? null : "2026-08-20", draft ? null : ACCOUNT],
  );
}
// Cinco parcelas de 1.200,00; hoje (20/11) as de 20/09, 20/10 e 19/11 estão vencidas.
async function seedSchedule(
  loanId: string,
  dueDates = ["2026-09-20", "2026-10-20", "2026-11-19", "2026-11-20", "2026-12-20"],
): Promise<void> {
  for (const [index, dueDate] of dueDates.entries()) {
    await client.query(
      `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
       values ($1, $2, $3, $4, 100000, 20000, 120000)`,
      [nextId(), loanId, index + 1, dueDate],
    );
  }
}
async function seedSession(token: string, personId: string): Promise<void> {
  await client.query(
    `insert into access.sessions (id, role, person_id, created_at, expires_at, last_seen_at, ip)
     values ($1, 'CLIENT', $2, $3, $4, $3, '203.0.113.5')`,
    [sessionIdOf(token), personId, NOW, new Date(NOW.getTime() + 2 * 3_600_000)],
  );
}
async function one<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query<T>(sql, params);
  const row = result.rows[0];
  if (row === undefined) throw new Error(`no row for: ${sql}`);
  return row;
}
async function outstanding(): Promise<unknown> {
  const res = await call("get", `/loans/${LOAN}`, asAna());
  expect(res.status).toBe(200);
  return res.body;
}
async function count(table: string): Promise<number> {
  return Number((await one<{ n: string }>(`select count(*)::text as n from ${table}`)).n);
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
    `insert into people.persons (id, full_name, cpf, phone) values
     ($1, 'Ana Souza', '52998224725', '+5511987654321'),
     ($2, 'Beto Moraes', '11144477735', '+5511987654302')`,
    [ANA, BETO],
  );
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta', true)", [ACCOUNT]);
  await client.query(
    `insert into payments.pix_receiver (id, key_type, key_value, receiver_name, city, updated_by)
     select $1, 'RANDOM', $2, 'José Credor', 'São Paulo', id from access.admin_users limit 1`,
    [RECEIVER, PIX_KEY],
  );
  for (const personId of [ANA, BETO]) {
    await client.query(
      `insert into access.portal_access (person_id, enabled, enabled_at, enabled_by)
       select $1, true, $2, id from access.admin_users limit 1`,
      [personId, NOW],
    );
  }
  await seedSession(TOKEN_ANA, ANA);
  await seedSession(TOKEN_BETO, BETO);
  await seedLoan(LOAN, "2026-0001", ANA);
  await seedSchedule(LOAN);
  await seedLoan(BETO_LOAN, "2026-0002", BETO);
  await seedSchedule(BETO_LOAN);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("E18-F03 A1: session and ownership", () => {
  it("answers 401 on the three routes without a session", async () => {
    expect((await options(LOAN, null)).status).toBe(401);
    expect((await charge("NEXT_INSTALLMENT", LOAN, null)).status).toBe(401);
    expect((await notify(UNKNOWN, null)).status).toBe(401);
  });

  it("answers the same 404 for another person's, unknown and malformed ids", async () => {
    const mine = await charge("NEXT_INSTALLMENT");
    const bodies: Res[] = [
      await options(BETO_LOAN),
      await options(UNKNOWN),
      await options("not-an-id"),
      await charge("NEXT_INSTALLMENT", BETO_LOAN),
      await charge("NEXT_INSTALLMENT", UNKNOWN),
      await charge("NEXT_INSTALLMENT", "not-an-id"),
      await notify(idOf(mine), asBeto()),
      await notify(UNKNOWN),
      await notify("not-an-id"),
    ];
    for (const res of bodies) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(bodies[0]?.body);
    }
    expect(await count("payments.payments")).toBe(0);
  });

  it("rejects an invalid option and a body that carries an amount", async () => {
    expect((await charge("EVERYTHING")).status).toBe(400);
    expect(
      (await call("post", `/loans/${LOAN}/pix-charges`, asAna(), { option: "NEXT_INSTALLMENT", amountCents: 1 }))
        .status,
    ).toBe(400);
  });
});

describe("E18-F03 A5: availability", () => {
  it("lists the next installment and the overdue total, never the key", async () => {
    const res = await options();
    expect(res.status).toBe(200);
    expect(res.body["pendingNotice"]).toBe(false);
    const list = res.body["options"] as { option: string; amountCents: number; installmentNumbers: number[] }[];
    expect(list.map((item) => [item.option, item.installmentNumbers])).toEqual([
      ["NEXT_INSTALLMENT", [1]],
      ["OVERDUE_TOTAL", [1, 2, 3]],
    ]);
    expect(JSON.stringify(res.body)).not.toContain(PIX_KEY);
  });

  it("offers the overdue total only with two or more overdue installments", async () => {
    await client.query("delete from lending.installments where loan_id = $1", [LOAN]);
    await seedSchedule(LOAN, ["2026-11-19", "2026-11-20", "2026-12-20", "2027-01-20", "2027-02-20"]);
    const list = (await options()).body["options"] as { option: string }[];
    expect(list.map((item) => item.option)).toEqual(["NEXT_INSTALLMENT"]);
    expect((await charge("OVERDUE_TOTAL")).status).toBe(422);
  });

  it.each([
    ["no receiving key configured", "delete from payments.pix_receiver"],
    ["inactive account", "update treasury.accounts set active = false"],
    ["contract not ACTIVE", "update lending.loans set status = 'PAID_OFF'"],
    ["nothing left to pay", "delete from lending.installments"],
  ])("answers empty options and 422 when %s", async (_name, sql) => {
    await client.query(sql);
    const res = await options();
    expect(res.status).toBe(200);
    expect(res.body["options"]).toEqual([]);
    const post = await charge("NEXT_INSTALLMENT");
    expect(post.status).toBe(422);
    expect(post.body["code"]).toBe("PIX_CHARGE_UNAVAILABLE");
    expect(await count("payments.pix_charges")).toBe(0);
  });

  it("answers 422 (not 500) when the data does not fit a BR Code", async () => {
    await client.query("update payments.pix_receiver set key_value = $1", ["k".repeat(120)]);
    const res = await charge("NEXT_INSTALLMENT");
    expect(res.status).toBe(422);
    expect(res.body["code"]).toBe("PIX_CHARGE_UNAVAILABLE");
    expect(await count("payments.pix_charges")).toBe(0);
  });

  it("ignores a person's Pix key still linked to the account (ADR-0020)", async () => {
    await client.query("insert into people.pix_keys (id, owner_person_id, type, value) values ($1, $2, 'RANDOM', $3)", [
      PERSON_KEY,
      BETO,
      "chave-de-uma-pessoa",
    ]);
    await client.query("update treasury.accounts set pix_key_id = $1", [PERSON_KEY]);
    const made = await charge("NEXT_INSTALLMENT");
    expect(String(made.body["brCode"])).toContain(PIX_KEY);
    expect(String(made.body["brCode"])).not.toContain("chave-de-uma-pessoa");
    await client.query("delete from payments.pix_receiver");
    expect((await options()).body["options"]).toEqual([]);
  });
});

describe("E18-F07: the system receiving key", () => {
  it("puts the configured name and city, without accents, in the BR Code", async () => {
    const brCode = String((await charge("NEXT_INSTALLMENT")).body["brCode"]);
    expect(brCode).toContain("5911Jose Credor");
    expect(brCode).toContain("6009Sao Paulo");
  });

  it("charges every contract to the same key, whatever its account", async () => {
    const mine = String((await charge("NEXT_INSTALLMENT")).body["brCode"]);
    const theirs = String((await charge("NEXT_INSTALLMENT", BETO_LOAN, asBeto())).body["brCode"]);
    expect(mine).toContain(PIX_KEY);
    expect(theirs).toContain(PIX_KEY);
  });

  it("gives a new charge on the same day after the key changes, and the old one can still be notified", async () => {
    const before = await charge("NEXT_INSTALLMENT");
    const saved = await admin
      .put("/api/v1/settings/pix-key")
      .set("If-Match", "1")
      .send({ type: "EMAIL", key: "nova@example.com", receiverName: "José Credor", city: "Recife" });
    expect(saved.status).toBe(200);
    const after = await charge("NEXT_INSTALLMENT");
    expect(idOf(after)).not.toBe(idOf(before));
    expect(String(after.body["brCode"])).toContain("nova@example.com");
    expect(String(after.body["brCode"])).not.toContain(PIX_KEY);
    expect((await charge("NEXT_INSTALLMENT")).body).toEqual(after.body);
    expect((await notify(idOf(before))).status).toBe(200);
  });
});

describe("E18-F03 A2: charge generation", () => {
  it("builds the BR Code on the server with the amount of the option and today's date", async () => {
    const listed = ((await options()).body["options"] as { option: string; amountCents: number }[])[0];
    const res = await charge("NEXT_INSTALLMENT");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ option: "NEXT_INSTALLMENT", amountCents: listed?.amountCents, chargeDate: TODAY });
    expect(String(res.body["txid"])).toMatch(/^PL[0-9A-F]{12}$/);
    expect(String(res.body["brCode"])).toContain(PIX_KEY);
    expect(Object.keys(res.body).sort()).toEqual(["amountCents", "brCode", "chargeDate", "id", "option", "txid"]);
    const stored = await one<{ person_id: string; account_id: string; loan_id: string }>(
      "select * from payments.pix_charges",
    );
    expect(stored).toMatchObject({ person_id: ANA, account_id: ACCOUNT, loan_id: LOAN });
  });

  it("returns the same charge for the same choice and amount on the same day", async () => {
    const first = await charge("NEXT_INSTALLMENT");
    const second = await charge("NEXT_INSTALLMENT");
    expect(second.body).toEqual(first.body);
    expect(await count("payments.pix_charges")).toBe(1);
  });

  it("answers two concurrent equal requests with one charge", async () => {
    const [a, b] = await Promise.all([charge("OVERDUE_TOTAL"), charge("OVERDUE_TOTAL")]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(idOf(a)).toBe(idOf(b));
    expect(await count("payments.pix_charges")).toBe(1);
  });

  it("generates another charge for another option or for another amount", async () => {
    const next = await charge("NEXT_INSTALLMENT");
    const total = await charge("OVERDUE_TOTAL");
    expect(idOf(total)).not.toBe(idOf(next));
    // Um pagamento confirmado muda o valor: a cobrança antiga não serve mais.
    const before = await charge("NEXT_INSTALLMENT");
    const noticed = await notify(idOf(before));
    await admin
      .post(`/api/v1/payments/${String(noticed.body["paymentId"])}/confirm`)
      .set("If-Match", "1")
      .send({});
    const after = await charge("NEXT_INSTALLMENT");
    expect(idOf(after)).not.toBe(idOf(before));
    expect(after.body["amountCents"]).not.toBe(before.body["amountCents"]);
  });

  it("refuses to generate while the contract has a notice in review", async () => {
    await notify(idOf(await charge("NEXT_INSTALLMENT")));
    const res = await charge("OVERDUE_TOTAL");
    expect(res.status).toBe(409);
    expect(res.body["code"]).toBe("PAYMENT_ALREADY_NOTIFIED");
    expect((await options()).body["pendingNotice"]).toBe(true);
  });

  it("records a CLIENT audit entry for a new charge, without the key or the BR Code", async () => {
    const res = await charge("NEXT_INSTALLMENT");
    await charge("NEXT_INSTALLMENT");
    const rows = await client.query<{ actor_type: string; actor_id: string; entity_id: string; after: unknown }>(
      "select actor_type, actor_id, entity_id, after from core.audit_log where action = 'pix_charge.generated'",
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ actor_type: "CLIENT", actor_id: ANA, entity_id: idOf(res) });
    const dump = JSON.stringify(rows.rows);
    expect(dump).not.toContain(PIX_KEY);
    expect(dump).not.toContain(String(res.body["brCode"]));
  });
});

describe("E18-F03 A3: amount equals the allocation preview", () => {
  it.each(["NEXT_INSTALLMENT", "OVERDUE_TOTAL"])(
    "%s: paying the amount today settles exactly the offered installments",
    async (option) => {
      const offered = (
        (await options()).body["options"] as { option: string; amountCents: number; installmentNumbers: number[] }[]
      ).find((item) => item.option === option);
      const preview = await admin
        .post("/api/v1/payments/allocation-preview")
        .send({ loanId: LOAN, amountCents: offered?.amountCents, paidAt: TODAY });
      expect(preview.status).toBe(200);
      const allocations = (
        preview.body as { allocations: { installmentNumber: number; installmentStatusAfter: string }[] }
      ).allocations;
      expect(allocations.map((item) => item.installmentNumber)).toEqual(offered?.installmentNumbers);
      expect(allocations.every((item) => item.installmentStatusAfter === "PAID")).toBe(true);
      expect((preview.body as { totals: { lateChargesCents: number } }).totals.lateChargesCents).toBeGreaterThan(0);
    },
  );

  it("confirming the overdue total in the admin settles installments 1 to 3 only", async () => {
    const total = await charge("OVERDUE_TOTAL");
    const noticed = await notify(idOf(total));
    const confirmed = await admin
      .post(`/api/v1/payments/${String(noticed.body["paymentId"])}/confirm`)
      .set("If-Match", "1")
      .send({});
    expect(confirmed.status).toBe(200);
    const detail = await admin.get(`/api/v1/loans/${LOAN}`);
    const statuses = (detail.body as { installments: { number: number; status: string }[] }).installments.map(
      (item) => item.status,
    );
    expect(statuses.slice(0, 3)).toEqual(["PAID", "PAID", "PAID"]);
    expect(statuses.slice(3)).not.toContain("PAID");
  });
});

describe("E18-F03 A4: notice", () => {
  it("creates a PENDING_REVIEW portal payment that changes no balance, allocation, ledger or event", async () => {
    const before = await outstanding();
    const made = await charge("NEXT_INSTALLMENT");
    const res = await notify(idOf(made));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(["paymentId", "status"]);
    expect(res.body["status"]).toBe("PENDING_REVIEW");
    const payment = await one<Record<string, unknown>>("select * from payments.payments");
    expect(payment).toMatchObject({
      id: res.body["paymentId"],
      loan_id: LOAN,
      person_id: ANA,
      account_id: ACCOUNT,
      amount_cents: made.body["amountCents"],
      method: "PIX",
      channel: "PORTAL",
      status: "PENDING_REVIEW",
      created_by: null,
      is_recovery: false,
    });
    const linked = await one<{ payment_id: string }>("select payment_id from payments.pix_charges");
    expect(linked.payment_id).toBe(res.body["paymentId"]);
    expect(await count("payments.payment_allocations")).toBe(0);
    expect(await count("core.outbox")).toBe(0);
    expect(await count("treasury.ledger_entries")).toBe(0);
    const after = await outstanding();
    expect(after).toEqual(before);
  });

  it("stores paid_at as the charge date", async () => {
    await notify(idOf(await charge("NEXT_INSTALLMENT")));
    const row = await one<{ paid_at: string }>("select paid_at::text as paid_at from payments.payments");
    expect(row.paid_at).toBe(TODAY);
  });

  it("records a CLIENT audit entry with the person, without the key or the BR Code", async () => {
    const made = await charge("NEXT_INSTALLMENT");
    const res = await notify(idOf(made));
    const rows = await client.query<{ actor_type: string; actor_id: string; entity_type: string; entity_id: string }>(
      "select actor_type, actor_id, entity_type, entity_id from core.audit_log where action = 'payment.notified'",
    );
    expect(rows.rows).toEqual([
      { actor_type: "CLIENT", actor_id: ANA, entity_type: "payment", entity_id: res.body["paymentId"] },
    ]);
    const dump = JSON.stringify((await client.query("select * from core.audit_log")).rows);
    expect(dump).not.toContain(PIX_KEY);
    expect(dump).not.toContain(String(made.body["brCode"]));
  });

  it("is idempotent while the payment is in review", async () => {
    const made = idOf(await charge("NEXT_INSTALLMENT"));
    const first = await notify(made);
    const second = await notify(made);
    expect(second).toEqual(first);
    expect(await count("payments.payments")).toBe(1);
  });

  it("answers concurrent repeated notices with one payment", async () => {
    const made = idOf(await charge("NEXT_INSTALLMENT"));
    const results = await Promise.all([notify(made), notify(made), notify(made)]);
    expect(results.map((item) => item.status)).toEqual([200, 200, 200]);
    expect(new Set(results.map((item) => item.body["paymentId"])).size).toBe(1);
    expect(await count("payments.payments")).toBe(1);
  });

  it.each(["CONFIRMED", "REJECTED", "REVERSED"])("answers 409 when repeating a notice already %s", async (status) => {
    const made = idOf(await charge("NEXT_INSTALLMENT"));
    await notify(made);
    await client.query("update payments.payments set status = $1", [status]);
    const res = await notify(made);
    expect(res.status).toBe(409);
    expect(res.body["code"]).toBe("PAYMENT_ALREADY_NOTIFIED");
  });

  it("answers 409 for a second pending notice in the same contract", async () => {
    const first = idOf(await charge("NEXT_INSTALLMENT"));
    const second = idOf(await charge("OVERDUE_TOTAL"));
    expect((await notify(first)).status).toBe(200);
    const res = await notify(second);
    expect(res.status).toBe(409);
    expect(res.body["code"]).toBe("PAYMENT_ALREADY_NOTIFIED");
    expect(await count("payments.payments")).toBe(1);
  });

  it("answers 409 (not 500) for two concurrent notices of different charges in the same contract", async () => {
    const first = idOf(await charge("NEXT_INSTALLMENT"));
    const second = idOf(await charge("OVERDUE_TOTAL"));
    const results = await Promise.all([notify(first), notify(second)]);
    expect(results.map((item) => item.status).sort()).toEqual([200, 409]);
    expect(await count("payments.payments")).toBe(1);
  });

  it("answers 409 PIX_CHARGE_EXPIRED for a charge of a previous day, and creates nothing", async () => {
    const made = idOf(await charge("NEXT_INSTALLMENT"));
    await client.query("update payments.pix_charges set charge_date = $1", [YESTERDAY]);
    const res = await notify(made);
    expect(res.status).toBe(409);
    expect(res.body["code"]).toBe("PIX_CHARGE_EXPIRED");
    expect(await count("payments.payments")).toBe(0);
  });

  it("returns the same pending payment even after the charge day passed", async () => {
    const made = idOf(await charge("NEXT_INSTALLMENT"));
    const first = await notify(made);
    await client.query("update payments.pix_charges set charge_date = $1", [YESTERDAY]);
    expect(await notify(made)).toEqual(first);
  });

  it("answers 422 when the contract is no longer ACTIVE at the notice", async () => {
    const made = idOf(await charge("NEXT_INSTALLMENT"));
    await client.query("update lending.loans set status = 'PAID_OFF'");
    const res = await notify(made);
    expect(res.status).toBe(422);
    expect(res.body["code"]).toBe("PIX_CHARGE_UNAVAILABLE");
    expect(await count("payments.payments")).toBe(0);
  });

  it("answers 429 on the fourth notice of the day, rejected ones included, and a rejection frees the contract", async () => {
    for (const expected of [200, 200, 200, 429]) {
      const made = idOf(await charge("NEXT_INSTALLMENT"));
      const res = await notify(made);
      expect(res.status).toBe(expected);
      if (expected === 429) expect(res.body["code"]).toBe("TOO_MANY_REQUESTS");
      // O administrador rejeita: o contrato fica livre para outra cobrança, mas o aviso segue contando.
      await client.query("update payments.payments set status = 'REJECTED'");
    }
    expect(await count("payments.payments")).toBe(3);
  });

  it("keeps the daily limit under concurrent notices in different contracts", async () => {
    const ids: string[] = [];
    for (let n = 0; n < 5; n++) {
      const loanId = uuid(200 + n);
      await seedLoan(loanId, `2026-010${String(n)}`, ANA);
      await seedSchedule(loanId);
      ids.push(idOf(await charge("NEXT_INSTALLMENT", loanId)));
    }
    const results = await Promise.all(ids.map((id) => notify(id)));
    expect(results.map((item) => item.status).sort()).toEqual([200, 200, 200, 429, 429]);
    expect(await count("payments.payments")).toBe(3);
  });

  it("does not count another person's notices in the daily limit", async () => {
    for (let n = 0; n < 3; n++) {
      await client.query("update payments.payments set status = 'REJECTED'");
      expect((await notify(idOf(await charge("NEXT_INSTALLMENT")))).status).toBe(200);
    }
    const beto = await charge("NEXT_INSTALLMENT", BETO_LOAN, asBeto());
    expect((await notify(idOf(beto), asBeto())).status).toBe(200);
  });
});
