import { describe, expect, it } from "vitest";
import { DueDateError, isoDate } from "@pilla/finance";
import type { SimulateLoanRequest } from "@pilla/schemas";
import { frequencyOf, simulate, simulateOpenEnded } from "./simulation";

describe("frequencyOf", () => {
  it("C1 (A3): gives DAY 7 for WEEKLY", () => {
    expect(frequencyOf("WEEKLY")).toEqual({ unit: "DAY", interval: 7 });
  });

  it("C1 (A3): gives DAY 15 for BIWEEKLY", () => {
    expect(frequencyOf("BIWEEKLY")).toEqual({ unit: "DAY", interval: 15 });
  });

  it("C1 (A3): gives MONTH 1 for MONTHLY", () => {
    expect(frequencyOf("MONTHLY")).toEqual({ unit: "MONTH", interval: 1 });
  });

  it("C1 (A3): gives MONTH 2 for BIMONTHLY", () => {
    expect(frequencyOf("BIMONTHLY")).toEqual({ unit: "MONTH", interval: 2 });
  });
});

describe("simulate", () => {
  const disbursementDate = isoDate("2026-11-14");

  const rfcRequest: SimulateLoanRequest = {
    type: "INSTALLMENT",
    principalCents: 500000,
    monthlyInterestRateBps: 633,
    installmentCount: 6,
    frequency: { unit: "MONTH", interval: 1 },
    firstDueDate: "2026-12-14",
  };

  it("C2 (A1): RFC-004 §5 example gives interest 190000n total 690000n installmentAmount 115000n", () => {
    const result = simulate(rfcRequest, disbursementDate);
    expect(result.interest).toBe(190000n);
    expect(result.total).toBe(690000n);
    expect(result.installmentAmount).toBe(115000n);
  });

  it("C2 (A1): RFC-004 §5 example schedule has length 6 and first line matches", () => {
    const result = simulate(rfcRequest, disbursementDate);
    expect(result.schedule).toHaveLength(6);
    expect(result.schedule[0]).toEqual({
      number: 1,
      dueDate: "2026-12-14",
      principal: 83333n,
      interest: 31667n,
      total: 115000n,
    });
  });

  const ca11Request: SimulateLoanRequest = {
    type: "INSTALLMENT",
    principalCents: 100000,
    monthlyInterestRateBps: 1000,
    installmentCount: 4,
    frequency: { unit: "DAY", interval: 7 },
    firstDueDate: "2026-11-21",
  };

  it("C3 (A2): CA-11 gives installmentAmount 27500n and total 110000n", () => {
    const result = simulate(ca11Request, disbursementDate);
    expect(result.installmentAmount).toBe(27500n);
    expect(result.total).toBe(110000n);
  });

  it("C4 (A6): throws DueDateError when firstDueDate equals disbursementDate", () => {
    const badRequest: SimulateLoanRequest = {
      ...rfcRequest,
      firstDueDate: "2026-11-14",
    };
    expect(() => simulate(badRequest, disbursementDate)).toThrow(DueDateError);
  });
});

describe("open-ended simulation", () => {
  const request: SimulateLoanRequest = {
    type: "INTEREST_ONLY",
    principalCents: 10000000,
    monthlyInterestRateBps: 600,
    fixedInstallmentCents: 800000,
    frequency: { unit: "MONTH", interval: 1 },
    firstDueDate: "2027-01-15",
  };

  it("projects bases A and B side by side", () => {
    const result = simulateOpenEnded(request, isoDate("2026-12-15"));
    expect(Number(result.firstPeriodInterest)).toBeGreaterThan(0);
    expect(Object.keys(result.projections).sort()).toEqual(["BASE_DEBT", "CURRENT_BALANCE"]);
  });

  it("requires the fixed installment", () => {
    const rest: SimulateLoanRequest = { ...request, fixedInstallmentCents: undefined };
    expect(() => simulateOpenEnded(rest, isoDate("2026-12-15"))).toThrow("fixedInstallmentCents is required");
  });

  it("requires the installment count in a closed schedule", () => {
    expect(() => simulate(request, isoDate("2026-12-15"))).toThrow("installmentCount is required");
  });
});

describe("simulate by installment amount", () => {
  const request: SimulateLoanRequest = {
    type: "INSTALLMENT",
    principalCents: 300000,
    installmentAmountCents: 100000,
    installmentCount: 4,
    frequency: { unit: "MONTH", interval: 1 },
    firstDueDate: "2026-12-10",
  };

  it("3.000,00 in 4 x 1.000,00 gives total 4.000,00, interest 1.000,00 and 8,33% a.m.", () => {
    const result = simulate(request, isoDate("2026-11-10"));
    expect(result.total).toBe(400000n);
    expect(result.interest).toBe(100000n);
    expect(result.installmentAmount).toBe(100000n);
    expect(result.monthlyRate).toBe(833n);
    expect(result.schedule.map((line) => line.total)).toEqual(Array(4).fill(100000n));
  });

  it("by rate the result carries the informed rate", () => {
    const byRate: SimulateLoanRequest = {
      type: request.type,
      principalCents: request.principalCents,
      monthlyInterestRateBps: 1000,
      installmentCount: request.installmentCount,
      frequency: request.frequency,
      firstDueDate: request.firstDueDate,
    };
    expect(simulate(byRate, isoDate("2026-11-10")).monthlyRate).toBe(1000n);
  });
});
