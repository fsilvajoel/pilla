import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { discountsGranted } from "./discounts-granted";

// RF-24 / RN-D09: o painel soma os descontos dos pagamentos CONFIRMED do mês, por data de pagamento.
const LOAN_ID = "01970000-0000-7000-8000-0000000000a1";
const PERSON_ID = "01970000-0000-7000-8000-0000000000c1";
const ACCOUNT_ID = "01970000-0000-7000-8000-0000000000c2";
const USER_ID = "01970000-0000-7000-8000-0000000000c3";

let handle: MigratedTestDb;
let client: PGlite;
let seq = 0;
const nextId = (): string => `01970000-0000-7000-8000-${String(++seq).padStart(12, "0")}`;

beforeAll(async () => {
  handle = await migratedTestDb();
  client = handle.client;
});
afterAll(async () => handle.close());
beforeEach(async () => {
  await client.query("delete from payments.payments");
});

async function addPayment(status: string, paidAt: string, discount: number): Promise<void> {
  await client.query(
    `insert into payments.payments (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status,
       created_by, discount_cents, discount_reason)
     values ($1, $2, $3, $4, $5, 1000, 'CASH', 'ADMIN', $6, $7, $8, $9)`,
    [nextId(), LOAN_ID, PERSON_ID, ACCOUNT_ID, paidAt, status, USER_ID, discount, discount > 0 ? "acordo" : null],
  );
}

describe("discountsGranted (RN-D09)", () => {
  it("is zero when no payment carries a discount", async () => {
    await addPayment("CONFIRMED", "2026-11-10", 0);
    expect(await discountsGranted(handle.db, "2026-11-01", "2026-11-30")).toBe(0);
  });

  it("sums only the CONFIRMED discounts paid inside the interval", async () => {
    await addPayment("CONFIRMED", "2026-11-01", 100);
    await addPayment("CONFIRMED", "2026-11-30", 250);
    await addPayment("CONFIRMED", "2026-10-31", 999);
    await addPayment("CONFIRMED", "2026-12-01", 999);
    await addPayment("PENDING_REVIEW", "2026-11-10", 999);
    await addPayment("REVERSED", "2026-11-10", 999);
    await addPayment("REJECTED", "2026-11-10", 999);
    expect(await discountsGranted(handle.db, "2026-11-01", "2026-11-30")).toBe(350);
  });
});
