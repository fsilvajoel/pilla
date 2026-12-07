import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { columnsOf, indexesOf, insertRow, testIds } from "../../db/table-contract";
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

  it("A1: has exactly the columns of pix_charges", async () => {
    expect(await columnsOf(client, "payments", "pix_charges")).toEqual([
      "account_id uuid not null",
      "amount_cents bigint not null",
      "br_code text not null",
      "charge_date date not null",
      "created_at timestamp with time zone not null default now()",
      "id uuid not null",
      "loan_id uuid not null",
      "option text not null",
      "payment_id uuid null",
      "person_id uuid not null",
      "receiver_version integer not null default 0",
      "txid text not null",
    ]);
  });

  it("A1: has no foreign key to other modules, only payment_id to payments (ADR-0002)", async () => {
    const { rows } = await client.query<{ column_name: string; foreign_table: string }>(
      `select a.attname as column_name, c.confrelid::regclass::text as foreign_table
         from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.contype = 'f' and c.conrelid = 'payments.pix_charges'::regclass`,
    );
    expect(rows).toEqual([{ column_name: "payment_id", foreign_table: "payments.payments" }]);
  });

  it("A1: has the indexes of pix_charges", async () => {
    expect(await indexesOf(client, "payments", "pix_charges")).toEqual([
      "CREATE UNIQUE INDEX pix_charges_day_key ON payments.pix_charges USING btree (loan_id, option, amount_cents, charge_date, account_id, receiver_version) WHERE (payment_id IS NULL)",
      "CREATE UNIQUE INDEX pix_charges_payment_id_key ON payments.pix_charges USING btree (payment_id)",
      "CREATE INDEX pix_charges_person_id_charge_date_idx ON payments.pix_charges USING btree (person_id, charge_date)",
      "CREATE UNIQUE INDEX pix_charges_pkey ON payments.pix_charges USING btree (id)",
      "CREATE UNIQUE INDEX pix_charges_txid_key ON payments.pix_charges USING btree (txid)",
    ]);
  });

  it.each(["NEXT_INSTALLMENT", "OVERDUE_TOTAL"])("A1: accepts the option %s", async (option) => {
    expect((await addCharge({ option })).affectedRows).toBe(1);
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

  it("A1/A2: still accepts ADMIN payments with created_by (existing rows stay valid)", async () => {
    expect((await addPayment({ channel: "ADMIN", created_by: id() })).affectedRows).toBe(1);
  });

  it("A1: accepts PORTAL with a null created_by and a null created_by is not NOT NULL anymore", async () => {
    const { rows } = await addPayment({ channel: "PORTAL", created_by: null });
    expect(rows[0]).toMatchObject({ channel: "PORTAL", created_by: null });
  });

  it("A1: refuses PORTAL with created_by filled and ADMIN with created_by null", async () => {
    await expect(addPayment({ channel: "PORTAL", created_by: id() })).rejects.toThrow(/check constraint/);
    await expect(addPayment({ channel: "ADMIN", created_by: null })).rejects.toThrow(/check constraint/);
  });

  it("A1: refuses an unknown channel", async () => {
    await expect(addPayment({ channel: "WEB", created_by: null })).rejects.toThrow(/check constraint/);
  });

  it("A1: allows one PENDING_REVIEW PORTAL payment per loan, refuses a second", async () => {
    const loanId = id();
    const portal = (status: string) => addPayment({ loan_id: loanId, channel: "PORTAL", created_by: null, status });
    await portal("PENDING_REVIEW");
    await expect(portal("PENDING_REVIEW")).rejects.toThrow(/unique constraint/);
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
