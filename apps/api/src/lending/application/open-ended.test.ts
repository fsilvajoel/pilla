import { describe, expect, it } from "vitest";
import type { LoanRow } from "../infra/schema";
import { ProblemException } from "../../core/http/problem-exception";
import { openEndedFactsOf, openEndedTermsOf, requireOpenEndedFields, rowsWithPending } from "./open-ended";

// RFC-006: R$ 5.000,00 a 10% a.m., parcela fixa R$ 600,00 (juros R$ 500,00 + amortização R$ 100,00 no 1º mês).
const STAMP = new Date("2026-11-14T12:00:00Z");
const loan: LoanRow = {
  id: "01970000-0000-7000-8000-0000000000a1",
  loanNumber: "2026-0001",
  personId: "01970000-0000-7000-8000-0000000000c1",
  type: "INTEREST_ONLY",
  status: "ACTIVE",
  principalCents: 500000,
  monthlyInterestRateBps: 1000,
  installmentAmountCents: null,
  installmentCount: null,
  fixedInstallmentCents: 60000,
  interestBase: "CURRENT_BALANCE",
  scheduledPrepaymentCents: null,
  prepaymentEveryPeriods: null,
  prepaymentPositions: null,
  equivalentRateBps: null,
  referenceRateBps: null,
  frequencyUnit: "MONTH",
  frequencyInterval: 1,
  firstDueDate: "2026-12-14",
  contractedAt: "2026-11-14",
  disbursedAt: "2026-11-14",
  accountId: "01970000-0000-7000-8000-0000000000c2",
  originLoanId: null,
  originType: null,
  capitalizedAmountCents: 0,
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 0,
  roundingStepCents: 500,
  writeOffReason: null,
  cancelReason: null,
  internalNotes: null,
  statusChangedAt: STAMP,
  createdAt: STAMP,
  updatedAt: STAMP,
  version: 1,
};

describe("openEndedTermsOf", () => {
  it("refuses a contract without fixed installment or interest base", () => {
    expect(() => openEndedTermsOf({ ...loan, fixedInstallmentCents: null })).toThrow(
      "loan is not an open-ended contract",
    );
    expect(() => openEndedTermsOf({ ...loan, interestBase: null })).toThrow("loan is not an open-ended contract");
    expect(() => openEndedTermsOf({ ...loan, interestBase: "OTHER" })).toThrow("loan is not an open-ended contract");
  });

  it("refuses a contract without disbursement date", () => {
    expect(() => openEndedTermsOf({ ...loan, disbursedAt: null })).toThrow("open-ended loan without disbursement date");
  });
});

describe("rowsWithPending", () => {
  it("adds the installments whose period already started and are not written yet, after every prepayment", () => {
    const rows = rowsWithPending(loan, [], [], "2027-01-20");
    expect(
      rows.map(({ id, number, dueDate, principalCents, interestCents, totalCents }) => ({
        id,
        number,
        dueDate,
        principalCents,
        interestCents,
        totalCents,
      })),
    ).toEqual([
      {
        id: "pending-1",
        number: 1,
        dueDate: "2026-12-14",
        principalCents: 10000,
        interestCents: 50000,
        totalCents: 60000,
      },
      {
        id: "pending-2",
        number: 2,
        dueDate: "2027-01-14",
        principalCents: 11000,
        interestCents: 49000,
        totalCents: 60000,
      },
      {
        id: "pending-3",
        number: 3,
        dueDate: "2027-02-14",
        principalCents: 12000,
        interestCents: 48000,
        totalCents: 60000,
      },
    ]);
    expect(rows.every((row) => row.loanId === loan.id && row.createdAt.getTime() === 8.64e15)).toBe(true);
  });

  it("keeps the rows as they are for a closed schedule or a contract not yet disbursed", () => {
    expect(rowsWithPending({ ...loan, type: "INSTALLMENT" }, [], [], "2027-01-20")).toEqual([]);
    expect(rowsWithPending({ ...loan, disbursedAt: null }, [], [], "2027-01-20")).toEqual([]);
  });
});

describe("openEndedTermsOf frequency", () => {
  it("keeps a frequency in days", () => {
    expect(openEndedTermsOf({ ...loan, frequencyUnit: "DAY", frequencyInterval: 15 }).frequency).toEqual({
      unit: "DAY",
      interval: 15,
    });
  });
});

describe("openEndedFactsOf", () => {
  it("counts only the installments written after the latest prepayment, in any order", () => {
    const at = (day: string): Date => new Date(`${day}T12:00:00Z`);
    const installments = [
      { principalCents: 10000, createdAt: at("2026-12-14") },
      { principalCents: 11000, createdAt: at("2027-01-14") },
    ];
    const prepayments = [
      { principalCents: 5000, confirmedAt: at("2026-12-20") },
      { principalCents: 7000, confirmedAt: at("2026-12-01") },
    ];
    const facts = openEndedFactsOf(installments, prepayments);
    expect(facts.prepaidPrincipal).toEqual([5000n, 7000n]);
    expect(facts.scheduledPrincipalSinceLastPrepayment).toBe(11000n);
  });
});

describe("requireOpenEndedFields", () => {
  it("passes the fixed installment and a valid base through", () => {
    expect(requireOpenEndedFields(60000, "BASE_DEBT")).toEqual({
      fixedInstallmentCents: 60000,
      interestBase: "BASE_DEBT",
    });
  });

  it.each([
    [null, "CURRENT_BALANCE"],
    [undefined, "CURRENT_BALANCE"],
    [60000, null],
    [60000, undefined],
    [60000, "OTHER"],
  ])("refuses fixed %s with base %s on the fixed installment field", (fixed, base) => {
    let field: string | undefined;
    try {
      requireOpenEndedFields(fixed, base);
    } catch (error) {
      if (error instanceof ProblemException) field = error.errors?.map((item) => item.field).join(",");
    }
    expect(field).toBe("fixedInstallmentCents");
  });
});
