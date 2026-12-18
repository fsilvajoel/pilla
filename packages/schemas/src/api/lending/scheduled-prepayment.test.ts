import { describe, expect, it } from "vitest";
import { createLoanRequest } from "./create-loan";
import { scheduledPrepaymentCount, scheduledPrepaymentIssues } from "./scheduled-prepayment";
import { scheduledPrepaymentLineSchema, simulateLoanRequest } from "./simulate-loan";

// PRD-005 RF-201 / CA-CP-10. Dinheiro em centavos (inteiros do pacote).
const base = {
  type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
  principalCents: 1000000,
  fixedInstallmentCents: 200000,
  installmentCount: 6,
  scheduledPrepaymentCents: 133000,
  prepaymentPositions: [2, 4, 6],
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2026-12-20",
};
const charges = { lateFeeBps: 200, lateInterestMonthlyBps: 100, gracePeriodDays: 0 };
const input = {
  principalCents: 1000000,
  fixedInstallmentCents: 200000,
  installmentCount: 6,
  scheduledPrepaymentCents: 133000,
  prepaymentPositions: [2, 4, 6],
};

describe("scheduledPrepaymentIssues", () => {
  it("accepts the Joel case", () => {
    expect(scheduledPrepaymentIssues(input)).toEqual([]);
  });

  it("accepts every-N-periods", () => {
    expect(scheduledPrepaymentIssues({ ...input, prepaymentPositions: undefined, prepaymentEveryPeriods: 2 })).toEqual(
      [],
    );
  });

  it("rejects a non-positive period and missing count", () => {
    expect(
      scheduledPrepaymentIssues({ ...input, prepaymentPositions: undefined, prepaymentEveryPeriods: 0 }),
    ).toContain("A periodicidade do reforço deve ser maior que zero.");
    expect(scheduledPrepaymentIssues({ ...input, installmentCount: undefined }).length).toBeGreaterThan(0);
    expect(scheduledPrepaymentCount({ prepaymentEveryPeriods: 2 })).toBe(0);
    expect(scheduledPrepaymentCount({})).toBe(0);
  });

  it.each([
    ["installmentCount", { installmentCount: 0 }],
    ["fixed", { fixedInstallmentCents: 0 }],
    ["prepayment", { scheduledPrepaymentCents: 0 }],
    ["both xor", { prepaymentEveryPeriods: 2 }],
    ["neither xor", { prepaymentPositions: undefined }],
    ["position above count", { prepaymentPositions: [2, 7] }],
    ["position zero", { prepaymentPositions: [0, 2] }],
    ["duplicate", { prepaymentPositions: [2, 2] }],
    ["empty positions", { prepaymentPositions: [] }],
    ["total <= principal", { principalCents: 1599000 }],
  ])("rejects %s", (_name, patch) => {
    expect(scheduledPrepaymentIssues({ ...input, ...patch }).length).toBeGreaterThan(0);
  });

  it("rejects total equal to principal", () => {
    // total = 6 × 200000 + 3 × 133000 = 1599000
    expect(scheduledPrepaymentIssues({ ...input, principalCents: 1599000 })).toEqual([
      "O total do contrato deve ser maior que o principal.",
    ]);
  });
});

describe("INSTALLMENT_SCHEDULED_PREPAYMENT requests", () => {
  it("simulate and create accept the Joel case, with optional reference rate", () => {
    expect(simulateLoanRequest.safeParse(base).success).toBe(true);
    expect(simulateLoanRequest.safeParse({ ...base, referenceRateBps: 1000 }).success).toBe(true);
    const created = { ...base, personId: "01936f8e-7b2c-7cde-8f00-000000000001", ...charges };
    expect(createLoanRequest.safeParse(created).success).toBe(true);
  });

  it("rejects the cross-validation errors and the monthly rate", () => {
    expect(simulateLoanRequest.safeParse({ ...base, prepaymentPositions: [2, 2] }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, prepaymentPositions: [9] }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, principalCents: 1599000 }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, fixedInstallmentCents: undefined }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, monthlyInterestRateBps: 1000 }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, installmentAmountCents: 1000 }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, installmentCount: undefined }).success).toBe(false);
    const created = { ...base, personId: "01936f8e-7b2c-7cde-8f00-000000000001", ...charges };
    expect(createLoanRequest.safeParse({ ...created, interestBase: "BASE_DEBT" }).success).toBe(false);
  });

  it("keeps the old types accepted and refuses scheduled fields on them", () => {
    const old = {
      type: "INSTALLMENT",
      principalCents: 1000000,
      monthlyInterestRateBps: 1000,
      installmentCount: 6,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
    };
    expect(simulateLoanRequest.safeParse(old).success).toBe(true);
    expect(simulateLoanRequest.safeParse({ ...old, scheduledPrepaymentCents: 1000 }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...old, type: "SINGLE_PAYMENT", installmentCount: 1 }).success).toBe(true);
    const io = { ...old, type: "INTEREST_ONLY", installmentCount: undefined, fixedInstallmentCents: 100000 };
    expect(simulateLoanRequest.safeParse(io).success).toBe(true);
  });
});

describe("scheduledPrepaymentLineSchema (RFC-009 §3.4)", () => {
  const line = {
    number: 2,
    dueDate: "2027-01-20",
    fixedCents: 200000,
    prepaymentCents: 133000,
    totalCents: 333000,
    principalCents: 166666,
    interestCents: 166334,
  };

  it("accepts a line whose total is the fixed installment plus the prepayment", () => {
    expect(scheduledPrepaymentLineSchema.safeParse(line).success).toBe(true);
  });

  it("refuses a line whose total is not fixed + prepayment", () => {
    expect(scheduledPrepaymentLineSchema.safeParse({ ...line, totalCents: 333001 }).success).toBe(false);
  });
});
