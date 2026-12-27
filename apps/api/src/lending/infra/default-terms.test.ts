import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato em SQL (RFC-005 §4): condições padrão com histórico (vigente = maior effective_from) e a
// numeração anual dos contratos.
describe("lending.default_terms (RFC-005 §4)", () => {
  let client: PGlite;
  const id = testIds();
  const add = (fields: Record<string, unknown> = {}) =>
    insertRow<{ rounding_step_cents: number; created_at: Date | null }>(client, "lending.default_terms", {
      id: id(),
      late_fee_bps: 200,
      late_interest_monthly_bps: 100,
      grace_period_days: 3,
      suggested_monthly_rate_bps: 1000,
      effective_from: "2026-11-16T00:00:00Z",
      created_by: id(),
      ...fields,
    });
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it.each([
    { field: "late_fee_bps", value: -1 },
    { field: "late_interest_monthly_bps", value: -1 },
    { field: "grace_period_days", value: -1 },
    { field: "suggested_monthly_rate_bps", value: -1 },
    { field: "rounding_step_cents", value: 0 },
  ])("refuses $field = $value", async ({ field, value }) => {
    await expect(add({ [field]: value })).rejects.toThrow(/check constraint/);
  });
});

describe("lending.loan_number_sequences (RFC-005 §4)", () => {
  let client: PGlite;
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it("starts a year at 0 and keeps one row per year", async () => {
    const { rows } = await insertRow<{ last_value: number }>(client, "lending.loan_number_sequences", { year: 2026 });
    expect(rows[0]?.last_value).toBe(0);
    await expect(insertRow(client, "lending.loan_number_sequences", { year: 2026 })).rejects.toThrow(
      /unique constraint/,
    );
  });

  it("refuses a negative last_value", async () => {
    await expect(insertRow(client, "lending.loan_number_sequences", { year: 2027, last_value: -1 })).rejects.toThrow(
      /check constraint/,
    );
  });
});
