import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §5, RN-C20): o teste não depende dos nomes TypeScript do schema.ts.
type Payment = { is_recovery: boolean; version: number; created_at: Date | null; updated_at: Date | null };

describe("payments.payments (RFC-005 §5)", () => {
  let client: PGlite;
  const id = testIds();
  const add = (fields: Record<string, unknown> = {}) =>
    insertRow<Payment>(client, "payments.payments", {
      id: id(),
      loan_id: id(),
      person_id: id(),
      account_id: id(),
      paid_at: "2026-11-16",
      amount_cents: 43500,
      method: "CASH",
      channel: "ADMIN",
      status: "PENDING_REVIEW",
      created_by: id(),
      ...fields,
    });
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it.each([
    { field: "amount_cents", value: 0 },
    { field: "method", value: "CARD" },
    { field: "channel", value: "WEB" },
    { field: "status", value: "PAID" },
  ])("refuses $field = $value", async ({ field, value }) => {
    await expect(add({ [field]: value })).rejects.toThrow(/check constraint/);
  });

  it("refuses a repeated pix_end_to_end_id and accepts many payments without one", async () => {
    await add({ method: "PIX", pix_end_to_end_id: "E00000000202611161200abcdef12345" });
    await expect(add({ method: "PIX", pix_end_to_end_id: "E00000000202611161200abcdef12345" })).rejects.toThrow(
      /unique constraint/,
    );
    const results = [await add({ pix_end_to_end_id: null }), await add({ pix_end_to_end_id: null })];
    expect(results.map((r) => r.affectedRows)).toEqual([1, 1]);
  });

  it("refuses a repeated idempotency_key", async () => {
    await add({ idempotency_key: "k-1" });
    await expect(add({ idempotency_key: "k-1" })).rejects.toThrow(/unique constraint/);
  });
});
