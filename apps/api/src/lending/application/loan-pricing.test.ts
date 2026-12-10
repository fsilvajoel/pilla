import { describe, expect, it } from "vitest";
import { ProblemException } from "../../core/http/problem-exception";
import { amendedPricing, creationPricing } from "./loan-pricing";

const month = { unit: "MONTH", interval: 1 } as const;
const base = { principalCents: 300000, installmentCount: 4, frequency: month };

function fieldOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof ProblemException) return error.errors?.map((e) => e.field).join(",");
  }
  return undefined;
}

describe("creationPricing", () => {
  it("by installment: rate is calculated (833 bps) and the amount is kept", () => {
    expect(creationPricing({ ...base, type: "INSTALLMENT", installmentAmountCents: 100000 })).toEqual({
      monthlyInterestRateBps: 833,
      installmentAmountCents: 100000,
    });
  });

  it("by rate: no amount", () => {
    expect(creationPricing({ ...base, type: "INSTALLMENT", monthlyInterestRateBps: 1000 })).toEqual({
      monthlyInterestRateBps: 1000,
      installmentAmountCents: null,
    });
  });

  it("SINGLE_PAYMENT counts one installment", () => {
    expect(
      creationPricing({ ...base, installmentCount: 1, type: "SINGLE_PAYMENT", installmentAmountCents: 330000 }),
    ).toEqual({ monthlyInterestRateBps: 1000, installmentAmountCents: 330000 });
  });

  it("neither rate nor amount is a validation error on the amount field", () => {
    expect(fieldOf(() => creationPricing({ ...base, type: "INSTALLMENT" }))).toContain("installmentAmountCents");
  });

  it("installments below the principal are a validation error on the amount field", () => {
    expect(fieldOf(() => creationPricing({ ...base, type: "INSTALLMENT", installmentAmountCents: 70000 }))).toContain(
      "installmentAmountCents",
    );
  });
});

const current = { ...base, type: "INSTALLMENT", monthlyInterestRateBps: 833, installmentAmountCents: 100000 };

describe("amendedPricing", () => {
  it("a new amount recalculates the rate", () => {
    expect(amendedPricing(current, { installmentAmountCents: 110000 })).toEqual({
      monthlyInterestRateBps: 1167,
      installmentAmountCents: 110000,
    });
  });

  it("a new rate drops the amount", () => {
    expect(amendedPricing(current, { monthlyInterestRateBps: 1000 })).toEqual({
      monthlyInterestRateBps: 1000,
      installmentAmountCents: null,
    });
  });

  it("changing principal, count, frequency or type keeps the amount and recalculates the rate", () => {
    expect(amendedPricing(current, { principalCents: 320000 })).toEqual({
      monthlyInterestRateBps: 625,
      installmentAmountCents: 100000,
    });
    expect(amendedPricing(current, { installmentCount: 5, principalCents: 400000 })).toEqual({
      monthlyInterestRateBps: 500,
      installmentAmountCents: 100000,
    });
    expect(amendedPricing(current, { frequency: { unit: "MONTH", interval: 2 } })).toEqual({
      monthlyInterestRateBps: 417,
      installmentAmountCents: 100000,
    });
    expect(amendedPricing(current, { type: "INSTALLMENT" })).toEqual({
      monthlyInterestRateBps: 833,
      installmentAmountCents: 100000,
    });
  });

  it("SINGLE_PAYMENT counts one installment", () => {
    const single = { ...current, type: "SINGLE_PAYMENT", installmentCount: 1, installmentAmountCents: 330000 };
    expect(amendedPricing(single, { principalCents: 300000 })).toEqual({
      monthlyInterestRateBps: 1000,
      installmentAmountCents: 330000,
    });
  });

  it("nothing about pricing changes: no pricing changes", () => {
    expect(amendedPricing(current, {})).toEqual({});
  });

  it("a contract by rate is untouched by changes of principal or count", () => {
    expect(amendedPricing({ ...current, installmentAmountCents: null }, { principalCents: 320000 })).toEqual({});
  });

  it("installments that no longer cover the principal are a validation error", () => {
    expect(fieldOf(() => amendedPricing(current, { principalCents: 500000 }))).toContain("installmentAmountCents");
  });

  it("SINGLE_PAYMENT ignores a stored installment count and a null count means one installment", () => {
    const single = { principalCents: 300000, frequency: month, installmentAmountCents: 330000 };
    const expected = { monthlyInterestRateBps: 1000, installmentAmountCents: 330000 };
    expect(creationPricing({ ...single, type: "SINGLE_PAYMENT", installmentCount: 4 })).toEqual(expected);
    expect(creationPricing({ ...single, type: "INSTALLMENT", installmentCount: null })).toEqual(expected);
  });

  it("errors that are not schedule errors are not disguised as validation errors", () => {
    expect(() =>
      creationPricing({ ...base, type: "INSTALLMENT", principalCents: 1.5, installmentAmountCents: 100000 }),
    ).toThrow(RangeError);
  });
});

describe("amendedPricing with INTEREST_ONLY (RFC-006)", () => {
  const interestOnly = { ...base, installmentCount: null, type: "INTEREST_ONLY", installmentAmountCents: null };

  it("refuses the installment amount: the fixed installment is the payment", () => {
    expect(
      fieldOf(() => amendedPricing({ ...interestOnly, monthlyInterestRateBps: 1000 }, { installmentAmountCents: 1 })),
    ).toBe("installmentAmountCents");
    expect(fieldOf(() => amendedPricing(current, { type: "INTEREST_ONLY", installmentAmountCents: 1 }))).toBe(
      "installmentAmountCents",
    );
  });

  it("keeps the rate when it does not change and only takes a new rate", () => {
    const stored = { ...interestOnly, monthlyInterestRateBps: 1000 };
    expect(amendedPricing(stored, { principalCents: 500000 })).toEqual({});
    expect(amendedPricing(stored, { monthlyInterestRateBps: 900 })).toEqual({ monthlyInterestRateBps: 900 });
  });

  it("a contract by installment amount turned INTEREST_ONLY drops the amount and keeps its rate", () => {
    expect(amendedPricing(current, { type: "INTEREST_ONLY" })).toEqual({ installmentAmountCents: null });
  });
});
