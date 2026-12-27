import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato em SQL da cobrança Pix e das mudanças em payments (E18-F02, ADR-0018, RFC-005 §5): sem depender do schema.ts.
describe("payments.pix_charges and PORTAL channel (E18-F02)", () => {
  let client: PGlite;
  const id = testIds();
  const addPayment = (fields: Record<string, unknown> = {}) =>
    insertRow<Record<string, unknown>>(client, "payments.payments", {
      id: id(),
      loan_id: id(),
      person_id: id(),
      account_id: id(),
      paid_at: "2026-11-16",
      amount_cents: 43500,
      method: "PIX",
      channel: "ADMIN",
      status: "PENDING_REVIEW",
      created_by: id(),
      ...fields,
    });
  const addCharge = (fields: Record<string, unknown> = {}) =>
    insertRow<Record<string, unknown>>(client, "payments.pix_charges", {
      id: id(),
      loan_id: id(),
      person_id: id(),
      account_id: id(),
      option: "NEXT_INSTALLMENT",
      amount_cents: 43500,
      txid: `PL${id().slice(-12)}`,
      charge_date: "2026-11-28",
      br_code: "000201",
      ...fields,
    });
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it("A1: has no foreign key to other modules, only payment_id to payments (ADR-0002)", async () => {
    const { rows } = await client.query<{ column_name: string; foreign_table: string }>(
      `select a.attname as column_name, c.confrelid::regclass::text as foreign_table
         from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.contype = 'f' and c.conrelid = 'payments.pix_charges'::regclass`,
    );
    expect(rows).toEqual([{ column_name: "payment_id", foreign_table: "payments.payments" }]);
  });

  it.each([
    { field: "option", value: "FREE_AMOUNT" },
    { field: "amount_cents", value: 0 },
    { field: "amount_cents", value: -1 },
  ])("A1: refuses pix_charges.$field = $value", async ({ field, value }) => {
    await expect(addCharge({ [field]: value })).rejects.toThrow(/check constraint/);
  });

  it("A1: refuses a repeated txid", async () => {
    await addCharge({ txid: "PLAAAAAAAAAAAA" });
    await expect(addCharge({ txid: "PLAAAAAAAAAAAA" })).rejects.toThrow(/unique constraint/);
  });

  it("A1/A4: refuses the same (loan, option, amount, date, account, key version) and accepts when any part differs", async () => {
    const base = { loan_id: id(), account_id: id() };
    await addCharge(base);
    await expect(addCharge(base)).rejects.toThrow(/unique constraint/);
    const others = [
      await addCharge({ ...base, option: "OVERDUE_TOTAL" }),
      await addCharge({ ...base, amount_cents: 1 }),
      await addCharge({ ...base, charge_date: "2026-11-29" }),
      await addCharge({ ...base, account_id: id() }),
      await addCharge({ ...base, receiver_version: 2 }),
    ];
    expect(others.map((r) => r.affectedRows)).toEqual([1, 1, 1, 1, 1]);
  });

  it("A1: links a charge to an existing payment, once, and refuses an unknown payment", async () => {
    const paymentId = id();
    await addPayment({ id: paymentId });
    expect((await addCharge({ payment_id: paymentId })).affectedRows).toBe(1);
    await expect(addCharge({ payment_id: paymentId })).rejects.toThrow(/unique constraint/);
    await expect(addCharge({ payment_id: id() })).rejects.toThrow(/foreign key constraint/);
  });

  it("A1: refuses PORTAL with created_by filled and ADMIN with created_by null", async () => {
    await expect(addPayment({ channel: "PORTAL", created_by: id() })).rejects.toThrow(/check constraint/);
    await expect(addPayment({ channel: "ADMIN", created_by: null })).rejects.toThrow(/check constraint/);
  });

  it("A1: the partial index ignores other statuses, other channels and other loans", async () => {
    const loanId = id();
    await addPayment({ loan_id: loanId, channel: "PORTAL", created_by: null, status: "PENDING_REVIEW" });
    const accepted = [
      await addPayment({ loan_id: loanId, channel: "PORTAL", created_by: null, status: "CONFIRMED" }),
      await addPayment({ loan_id: loanId, channel: "PORTAL", created_by: null, status: "REJECTED" }),
      await addPayment({ loan_id: loanId, channel: "ADMIN", status: "PENDING_REVIEW" }),
      await addPayment({ channel: "PORTAL", created_by: null, status: "PENDING_REVIEW" }),
    ];
    expect(accepted.map((r) => r.affectedRows)).toEqual([1, 1, 1, 1]);
  });
});
