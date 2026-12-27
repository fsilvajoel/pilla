import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §5): alocação só acrescenta; o estorno marca reversed_at.
describe("payments.payment_allocations (RFC-005 §5)", () => {
  let client: PGlite;
  const id = testIds();
  let paymentId = "";
  const add = (fields: Record<string, unknown> = {}) =>
    insertRow<{ reversed_at: Date | null; created_at: Date | null }>(client, "payments.payment_allocations", {
      id: id(),
      payment_id: paymentId,
      loan_id: id(),
      installment_id: id(),
      late_charges_cents: 0,
      interest_cents: 10000,
      principal_cents: 33500,
      ...fields,
    });
  beforeAll(async () => {
    ({ client } = await migratedTestDb());
    paymentId = id();
    await insertRow(client, "payments.payments", {
      id: paymentId,
      loan_id: id(),
      person_id: id(),
      account_id: id(),
      paid_at: "2026-11-16",
      amount_cents: 43500,
      method: "CASH",
      channel: "ADMIN",
      status: "CONFIRMED",
      created_by: id(),
    });
  });
  afterAll(async () => client.close());

  it.each(["late_charges_cents", "interest_cents", "principal_cents"])("refuses a negative %s", async (field) => {
    await expect(add({ [field]: -1 })).rejects.toThrow(/check constraint/);
  });

  it("refuses a payment that does not exist", async () => {
    await expect(add({ payment_id: "01970000-0000-7000-8000-ffffffffffff" })).rejects.toThrow(/foreign key constraint/);
  });
});
