import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import type { RequestActor } from "../../core/public/actor";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../core/http/test-app";
import { DATABASE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { PaymentsService } from "../application/payments-service";
import { PaymentsController } from "./payments.controller";

const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(3);
const LOAN = uuid(11);
const REASON = "aviso sem entrada no extrato";
const ACTOR: RequestActor = { type: "ADMIN", adminUserId: uuid(77), ip: "203.0.113.7" };
let counter = 100;
const nextId = (): string => uuid(++counter);

let client: PGlite;
let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  const migrated = await migratedTestDb();
  client = migrated.client;
  app = await createTestApp([PaymentsController], [PaymentsService, { provide: DATABASE, useValue: migrated.db }], {
    actor: ACTOR,
  });
  baseUrl = await app.getUrl();
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // Hoje em Brasília: 2026-11-20.
  vi.setSystemTime(new Date("2026-11-20T15:00:00Z"));
  await client.query("delete from payments.pix_charges");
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
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents, status_changed_at)
     values ($1, '2026-0001', $2, 'INSTALLMENT', 'ACTIVE', 500000, 633, 5, 'MONTH', 1, '2026-09-20', '2026-08-15',
        '2026-08-20', $3, 250, 120, 0, 500, '2026-08-20T12:00:00Z')`,
    [LOAN, PERSON, ACCOUNT],
  );
  for (const [index, dueDate] of ["2026-09-20", "2026-10-20", "2026-11-19", "2026-11-20", "2026-12-20"].entries()) {
    await client.query(
      `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
       values ($1, $2, $3, $4, 100000, 20000, 120000)`,
      [nextId(), LOAN, index + 1, dueDate],
    );
  }
});
afterEach(() => {
  vi.useRealTimers();
});

const TXID = "PLABC123456789";

async function seedPayment(channel: "ADMIN" | "PORTAL", withTxid: boolean): Promise<string> {
  const id = nextId();
  await client.query(
    `insert into payments.payments
       (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by)
     values ($1, $2, $3, $4, '2026-11-20', 126000, 'PIX', $5, 'PENDING_REVIEW', $6)`,
    [id, LOAN, PERSON, ACCOUNT, channel, channel === "ADMIN" ? uuid(4) : null],
  );
  if (withTxid) {
    await client.query(
      `insert into payments.pix_charges
         (id, loan_id, person_id, account_id, option, amount_cents, txid, charge_date, br_code, payment_id)
       values ($1, $2, $3, $4, 'NEXT_INSTALLMENT', 126000, $5, '2026-11-20', '000201', $6)`,
      [nextId(), LOAN, PERSON, ACCOUNT, TXID, id],
    );
  }
  return id;
}

type Item = { id: string; channel: string; txid: string | null; status: string; allocations?: unknown[] };

async function auditRows(): Promise<{ actor_type: string; actor_id: string | null; action: string }[]> {
  const result = await client.query<{ actor_type: string; actor_id: string | null; action: string }>(
    "select actor_type, actor_id, action from core.audit_log order by at, id",
  );
  return result.rows;
}

describe("conferência de pagamento do portal (E18-F05)", () => {
  it("A1: GET /payments returns channel and txid, null txid for ADMIN payments", async () => {
    const admin = await seedPayment("ADMIN", false);
    const portal = await seedPayment("PORTAL", true);
    const res = await request(baseUrl).get("/api/v1/payments");
    expect(res.status).toBe(200);
    const items = (res.body as { items: Item[] }).items;
    expect(items.find((item) => item.id === admin)).toMatchObject({ channel: "ADMIN", txid: null });
    expect(items.find((item) => item.id === portal)).toMatchObject({ channel: "PORTAL", txid: TXID });
  });

  it("A2: confirming a PORTAL payment returns channel and txid, writes the allocation and audits ADMIN", async () => {
    const id = await seedPayment("PORTAL", true);
    const res = await request(baseUrl).post(`/api/v1/payments/${id}/confirm`).set("If-Match", "1").send({});
    expect(res.status).toBe(200);
    const body = res.body as Item;
    expect(body).toMatchObject({ status: "CONFIRMED", channel: "PORTAL", txid: TXID });
    expect(body.allocations?.length).toBeGreaterThan(0);
    const stored = await client.query<{ total: string }>(
      "select sum(principal_cents + interest_cents + late_charges_cents)::text as total from payments.payment_allocations where payment_id = $1",
      [id],
    );
    expect(stored.rows[0]?.total).toBe("126000");
    const rows = await auditRows();
    expect(rows).toEqual([{ actor_type: "ADMIN", actor_id: ACTOR.adminUserId, action: "payment.confirmed" }]);
  });

  it("A2: rejecting a PORTAL payment returns channel and txid, has no allocation and audits ADMIN", async () => {
    const id = await seedPayment("PORTAL", true);
    const res = await request(baseUrl)
      .post(`/api/v1/payments/${id}/reject`)
      .set("If-Match", "1")
      .send({ reason: REASON });
    expect(res.status).toBe(200);
    expect(res.body as Item).toMatchObject({ status: "REJECTED", channel: "PORTAL", txid: TXID });
    const stored = await client.query("select 1 from payments.payment_allocations where payment_id = $1", [id]);
    expect(stored.rows).toHaveLength(0);
    expect(await auditRows()).toEqual([
      { actor_type: "ADMIN", actor_id: ACTOR.adminUserId, action: "payment.rejected" },
    ]);
  });

  it("A3: reversing a confirmed PORTAL payment works with created_by null", async () => {
    const id = await seedPayment("PORTAL", true);
    await request(baseUrl).post(`/api/v1/payments/${id}/confirm`).set("If-Match", "1").send({});
    const res = await request(baseUrl)
      .post(`/api/v1/payments/${id}/reverse`)
      .set("If-Match", "2")
      .send({ reason: REASON });
    expect(res.status).toBe(200);
    expect(res.body as Item).toMatchObject({ status: "REVERSED", channel: "PORTAL", txid: TXID });
  });
});
