import { describe, expect, it } from "vitest";
import { renegotiateLoanRequest } from "./renegotiate-loan";

describe("renegotiateLoanRequest (E10-F06, A9)", () => {
  it("C17: requires firstDueDate", () => {
    expect(renegotiateLoanRequest.safeParse({}).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ monthlyInterestRateBps: 500 }).success).toBe(false);
    expect(renegotiateLoanRequest.parse({ firstDueDate: "2027-01-15" })).toEqual({ firstDueDate: "2027-01-15" });
  });

  it("C17: accepts rate, count and frequency adjustments", () => {
    const full = {
      firstDueDate: "2027-01-15",
      monthlyInterestRateBps: 500,
      installmentCount: 4,
      frequency: { unit: "DAY", interval: 15 },
    };
    expect(renegotiateLoanRequest.parse(full)).toEqual(full);
  });

  it("C18: rejects fields outside the adjustments", () => {
    const base = { firstDueDate: "2027-01-15" };
    expect(renegotiateLoanRequest.safeParse({ ...base, principalCents: 1000 }).success).toBe(false);
    expect(
      renegotiateLoanRequest.safeParse({ ...base, personId: "01970000-0000-7000-8000-000000000001" }).success,
    ).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ ...base, loanNumber: "2027-0001" }).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ ...base, capitalizedAmountCents: 100 }).success).toBe(false);
  });

  it("C18: rejects invalid values", () => {
    const base = { firstDueDate: "2027-01-15" };
    expect(renegotiateLoanRequest.safeParse({ firstDueDate: "2027-02-30" }).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ firstDueDate: "15/01/2027" }).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ ...base, monthlyInterestRateBps: -1 }).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ ...base, installmentCount: 0 }).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ ...base, frequency: { unit: "YEAR", interval: 1 } }).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ ...base, frequency: { unit: "MONTH", interval: 0 } }).success).toBe(
      false,
    );
  });

  describe("INSTALLMENT_SCHEDULED_PREPAYMENT (RFC-009 §3.8)", () => {
    const scheduled = {
      firstDueDate: "2027-01-15",
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      installmentCount: 6,
      fixedInstallmentCents: 300000,
      scheduledPrepaymentCents: 200000,
      prepaymentEveryPeriods: 3,
    } as const;

    it("accepts the reinforcement fields with periodicity or positions", () => {
      expect(renegotiateLoanRequest.parse(scheduled)).toEqual(scheduled);
      const withPositions = {
        firstDueDate: scheduled.firstDueDate,
        type: scheduled.type,
        installmentCount: scheduled.installmentCount,
        fixedInstallmentCents: scheduled.fixedInstallmentCents,
        scheduledPrepaymentCents: scheduled.scheduledPrepaymentCents,
        prepaymentPositions: [3, 6],
      };
      expect(renegotiateLoanRequest.parse(withPositions)).toEqual(withPositions);
    });

    it("rejects missing fields, a client rate, an interest base and both periodicity forms", () => {
      const noValue = {
        firstDueDate: scheduled.firstDueDate,
        type: scheduled.type,
        installmentCount: scheduled.installmentCount,
        fixedInstallmentCents: scheduled.fixedInstallmentCents,
        prepaymentEveryPeriods: scheduled.prepaymentEveryPeriods,
      };
      expect(renegotiateLoanRequest.safeParse(noValue).success).toBe(false);
      expect(renegotiateLoanRequest.safeParse({ ...scheduled, monthlyInterestRateBps: 500 }).success).toBe(false);
      expect(renegotiateLoanRequest.safeParse({ ...scheduled, interestBase: "BASE_DEBT" }).success).toBe(false);
      expect(renegotiateLoanRequest.safeParse({ ...scheduled, prepaymentPositions: [3] }).success).toBe(false);
    });

    it("rejects the reinforcement fields on another type", () => {
      const other = { firstDueDate: "2027-01-15", type: "INSTALLMENT", installmentCount: 3 } as const;
      expect(renegotiateLoanRequest.safeParse({ ...other, scheduledPrepaymentCents: 100 }).success).toBe(false);
    });
  });
});
