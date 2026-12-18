import { isoDate } from "@pilla/finance";
import { describe, expect, it } from "vitest";
import type { ConfirmedPrepayment } from "../../payments/public/confirmed-allocations";
import type { InstallmentRow, LoanRow } from "../infra/schema";
import {
  dashboardOpenEndedOf,
  openEndedDetailOf,
  portalPrepaymentQuoteOf,
  prepaymentQuoteOf,
  type OpenEndedLoanState,
} from "./open-ended-view";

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

function row(number: number, dueDate: string, principalCents: number, interestCents: number): InstallmentRow {
  return {
    id: `01970000-0000-7000-8000-0000000001${String(number).padStart(2, "0")}`,
    loanId: loan.id,
    number,
    dueDate,
    principalCents,
    interestCents,
    totalCents: principalCents + interestCents,
    scheduledPrepaymentCents: null,
    createdAt: new Date(`${dueDate}T00:00:00Z`),
  };
}

function prepayment(paidAt: string, principalCents: number): ConfirmedPrepayment {
  return {
    paymentId: `01970000-0000-7000-8000-0000000002${paidAt.slice(8, 10)}`,
    amountCents: principalCents,
    principalCents,
    paidAt,
    confirmedAt: new Date(`${paidAt}T12:00:00Z`),
  };
}

const fresh: OpenEndedLoanState = { loan, rows: [], allocations: [], prepayments: [] };

describe("openEndedDetailOf", () => {
  it("before any installment: next one comes from the terms and the payoff date is projected", () => {
    expect(openEndedDetailOf(fresh)).toMatchObject({
      unscheduledPrincipalCents: 500000,
      baseDebtCents: 500000,
      nextDueDate: "2026-12-14",
      nextInterestCents: 50000,
      nextAmortizationCents: 10000,
      interestReceivedCents: 0,
      prepayments: [],
    });
    expect(openEndedDetailOf(fresh).projectedPayoffDate).not.toBeNull();
  });

  it("an installment written and unpaid is the next one, with what is still open", () => {
    const detail = openEndedDetailOf({ ...fresh, rows: [row(1, "2026-12-14", 10000, 50000)] });
    expect(detail).toMatchObject({ nextDueDate: "2026-12-14", nextInterestCents: 50000, nextAmortizationCents: 10000 });
  });

  it("a fixed installment equal to the interest never ends: no payoff date", () => {
    const endless = openEndedDetailOf({ ...fresh, loan: { ...loan, fixedInstallmentCents: 50000 } });
    expect(endless.projectedPayoffDate).toBeNull();
    expect(endless.nextAmortizationCents).toBe(0);
  });

  it("a prepayment of the whole balance leaves nothing next and no date where the new interest starts", () => {
    const detail = openEndedDetailOf({ ...fresh, prepayments: [prepayment("2026-11-20", 500000)] });
    expect(detail).toMatchObject({
      unscheduledPrincipalCents: 0,
      nextDueDate: null,
      nextInterestCents: 0,
      nextAmortizationCents: 0,
      projectedPayoffDate: null,
    });
    expect(detail.prepayments).toEqual([
      expect.objectContaining({ interestBeforeCents: 50000, interestAfterCents: 0, effectiveFromDueDate: null }),
    ]);
  });

  it("a prepayment after a written installment takes effect on the next due date with less interest", () => {
    const state = {
      ...fresh,
      rows: [row(1, "2026-12-14", 10000, 50000)],
      prepayments: [prepayment("2026-12-20", 100000)],
    };
    expect(openEndedDetailOf(state).prepayments).toEqual([
      expect.objectContaining({
        interestBeforeCents: 49000,
        interestAfterCents: 39000,
        effectiveFromDueDate: "2027-01-14",
      }),
    ]);
  });

  it("a partly paid installment shows what is open and counts the interest received", () => {
    const first = row(1, "2026-12-14", 10000, 50000);
    const allocations = [
      {
        installmentId: first.id,
        principalCents: 0,
        interestCents: 20000,
        lateChargesCents: 0,
        discountInterestCents: 0,
        discountLateChargesCents: 0,
        payments: [{ paidAt: "2026-12-14", lateChargesCents: 0, interestCents: 20000, principalCents: 0 }],
      },
    ];
    expect(openEndedDetailOf({ ...fresh, rows: [first], allocations })).toMatchObject({
      nextInterestCents: 30000,
      nextAmortizationCents: 10000,
      interestReceivedCents: 20000,
    });
  });

  it("a prepayment with no principal after the balance was settled has no interest before nor after", () => {
    const state = { ...fresh, prepayments: [prepayment("2026-11-20", 500000), prepayment("2026-11-21", 0)] };
    expect(openEndedDetailOf(state).prepayments[1]).toMatchObject({ interestBeforeCents: 0, interestAfterCents: 0 });
  });

  it("all principal written in installments: the payoff date is the last due date", () => {
    const rows = [row(1, "2026-12-14", 500000, 50000)];
    const small = { ...loan, fixedInstallmentCents: 550000 };
    expect(openEndedDetailOf({ ...fresh, loan: small, rows }).projectedPayoffDate).toBe("2026-12-14");
  });
});

describe("prepaymentQuoteOf", () => {
  it("pays the installments already due first and the rest goes to the unscheduled principal", () => {
    const state = { ...fresh, rows: [row(1, "2026-12-14", 10000, 50000)] };
    const quote = prepaymentQuoteOf(state, 100000, isoDate("2026-12-14"));
    expect(quote.toInstallmentsCents).toBe(60000);
    expect(quote.prepaymentPrincipalCents).toBe(40000);
    expect(quote.after.unscheduledPrincipalCents).toBeLessThan(quote.before.unscheduledPrincipalCents);
    expect(quote.shortcuts.halfCents % 500).toBe(0);
  });

  it("the portal quote has no shortcuts", () => {
    const quote = portalPrepaymentQuoteOf(fresh, 100000, isoDate("2026-11-20"));
    expect(Object.keys(quote).sort()).toEqual([
      "after",
      "amountCents",
      "before",
      "date",
      "effectiveFromDueDate",
      "prepaymentPrincipalCents",
      "toInstallmentsCents",
    ]);
    expect(quote).toMatchObject({ amountCents: 100000, toInstallmentsCents: 0, prepaymentPrincipalCents: 100000 });
  });

  it("an endless contract has no remaining count nor future interest", () => {
    const endless = { ...fresh, loan: { ...loan, fixedInstallmentCents: 50000 } };
    expect(prepaymentQuoteOf(endless, 1000, isoDate("2026-11-20")).before).toMatchObject({
      remainingInstallments: null,
      futureInterestCents: null,
    });
  });
});

describe("dashboardOpenEndedOf", () => {
  it("counts this month's prepayments and flags contracts with only interest for six whole months", () => {
    const withPrepayments = {
      ...fresh,
      prepayments: [prepayment("2027-05-02", 10000), prepayment("2027-06-03", 20000)],
    };
    const idle = { ...fresh, loan: { ...loan, id: "01970000-0000-7000-8000-0000000000a2", loanNumber: "2026-0002" } };
    const almost = { ...idle, loan: { ...idle.loan, disbursedAt: "2026-12-20" } };
    const view = dashboardOpenEndedOf([withPrepayments, idle, almost], "2027-06-14");
    expect(view.loanCount).toBe(3);
    expect(view.prepaymentsThisMonth).toEqual({ count: 1, amountCents: 20000 });
    expect(view.interestOnlyWithoutPrepayment).toEqual([
      { loanId: idle.loan.id, loanNumber: "2026-0002", personId: loan.personId, monthsSinceLastPrepayment: 7 },
    ]);
  });
});
