import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §4, ADR-0008): o teste não depende dos nomes TypeScript do schema.ts.
type Loan = {
  capitalized_amount_cents: number;
  version: number;
  status_changed_at: Date | null;
  created_at: Date | null;
  updated_at: Date | null;
};

describe("lending.loans (RFC-005 §4)", () => {
  let client: PGlite;
  const id = testIds();
  let number = 0;
  const add = (fields: Record<string, unknown> = {}) =>
    insertRow<Loan>(client, "lending.loans", {
      id: id(),
      loan_number: `2026-${String(++number).padStart(4, "0")}`,
      person_id: id(),
      type: "INSTALLMENT",
      status: "DRAFT",
      principal_cents: 100000,
      monthly_interest_rate_bps: 1000,
      installment_count: 3,
      frequency_unit: "MONTH",
      frequency_interval: 1,
      first_due_date: "2026-12-16",
      contracted_at: "2026-11-16",
      account_id: id(),
      late_fee_bps: 200,
      late_interest_monthly_bps: 100,
      grace_period_days: 0,
      rounding_step_cents: 500,
      ...fields,
    });
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it("refuses a repeated loan_number", async () => {
    await add({ loan_number: "2025-0001" });
    await expect(add({ loan_number: "2025-0001" })).rejects.toThrow(/unique constraint/);
  });

  it.each(["2026-1", "26-0001", "2026/0001", "2026-00a1"])("refuses the loan_number %s (AAAA-NNNN)", async (n) => {
    await expect(add({ loan_number: n })).rejects.toThrow(/check constraint/);
  });

  it.each(["DRAFT", "CANCELLED"])("accepts the status %s without disbursed_at", async (status) => {
    expect((await add({ status })).affectedRows).toBe(1);
  });

  it.each(["ACTIVE", "PAID_OFF", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF"])(
    "requires disbursed_at in the status %s",
    async (status) => {
      await expect(add({ status })).rejects.toThrow(/check constraint/);
      expect((await add({ status, disbursed_at: "2026-11-16" })).affectedRows).toBe(1);
    },
  );

  it("accepts an INTEREST_ONLY loan without installment_count", async () => {
    expect(
      (
        await add({
          type: "INTEREST_ONLY",
          installment_count: null,
          fixed_installment_cents: 60000,
          interest_base: "BASE_DEBT",
        })
      ).affectedRows,
    ).toBe(1);
  });

  // RFC-009 §3.2: INSTALLMENT_SCHEDULED_PREPAYMENT (T-API-05); o CHECK `loans_type_fields_check` tem três ramos.
  const scheduled = {
    type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
    installment_count: 6,
    fixed_installment_cents: 200000,
    scheduled_prepayment_cents: 133000,
    prepayment_every_periods: 2,
    equivalent_rate_bps: 998,
    monthly_interest_rate_bps: 998,
  };

  it("accepts a scheduled prepayment loan by periodicity or by positions", async () => {
    expect((await add(scheduled)).affectedRows).toBe(1);
    expect(
      (await add({ ...scheduled, prepayment_every_periods: null, prepayment_positions: [2, 4, 6] })).affectedRows,
    ).toBe(1);
  });

  it.each([
    { name: "both periodicity and positions", fields: { prepayment_positions: [2, 4] } },
    { name: "neither periodicity nor positions", fields: { prepayment_every_periods: null } },
    { name: "a zero prepayment", fields: { scheduled_prepayment_cents: 0 } },
    { name: "a missing prepayment", fields: { scheduled_prepayment_cents: null } },
    { name: "a missing equivalent rate", fields: { equivalent_rate_bps: null } },
    { name: "an interest_base", fields: { interest_base: "BASE_DEBT" } },
    { name: "an installment_amount_cents", fields: { installment_amount_cents: 100000 } },
    { name: "a missing fixed installment", fields: { fixed_installment_cents: null } },
    { name: "a zero periodicity", fields: { prepayment_every_periods: 0 } },
    { name: "an empty positions list", fields: { prepayment_every_periods: null, prepayment_positions: [] } },
    { name: "a negative reference rate", fields: { reference_rate_bps: -1 } },
  ])("refuses a scheduled prepayment loan with $name", async ({ fields }) => {
    await expect(add({ ...scheduled, ...fields })).rejects.toThrow(/check constraint/);
  });

  it.each([
    { type: "INSTALLMENT", fields: { scheduled_prepayment_cents: 1000 } },
    { type: "INSTALLMENT", fields: { prepayment_every_periods: 2 } },
    { type: "INSTALLMENT", fields: { prepayment_positions: [1] } },
    { type: "INSTALLMENT", fields: { equivalent_rate_bps: 998 } },
    { type: "INSTALLMENT", fields: { reference_rate_bps: 998 } },
    { type: "INSTALLMENT", fields: { fixed_installment_cents: 1000 } },
    {
      type: "INTEREST_ONLY",
      fields: {
        installment_count: null,
        fixed_installment_cents: 60000,
        interest_base: "BASE_DEBT",
        equivalent_rate_bps: 1,
      },
    },
  ])("keeps the scheduled prepayment fields out of $type ($fields)", async ({ type, fields }) => {
    await expect(add({ type, ...fields })).rejects.toThrow(/check constraint/);
  });

  it.each(["INSTALLMENT", "SINGLE_PAYMENT", "CUSTOM"])("requires installment_count in the type %s", async (type) => {
    await expect(add({ type, installment_count: null })).rejects.toThrow(/check constraint/);
  });

  it.each([
    { field: "type", value: "LEASING" },
    { field: "status", value: "OPEN" },
    { field: "frequency_unit", value: "WEEK" },
    { field: "origin_type", value: "MIGRATION" },
    { field: "principal_cents", value: 0 },
    { field: "monthly_interest_rate_bps", value: -1 },
    { field: "installment_amount_cents", value: 0 },
    { field: "installment_count", value: 0 },
    { field: "frequency_interval", value: 0 },
    { field: "capitalized_amount_cents", value: -1 },
    { field: "late_fee_bps", value: -1 },
    { field: "late_interest_monthly_bps", value: -1 },
    { field: "grace_period_days", value: -1 },
    { field: "rounding_step_cents", value: 0 },
  ])("refuses $field = $value", async ({ field, value }) => {
    await expect(add({ [field]: value })).rejects.toThrow(/check constraint/);
  });

  it("refuses an origin loan that does not exist", async () => {
    await expect(add({ origin_loan_id: "01970000-0000-7000-8000-ffffffffffff" })).rejects.toThrow(
      /foreign key constraint/,
    );
  });
});
