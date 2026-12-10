import { describe, expect, it } from "vitest";
import { paymentConfirmedV1 } from "../../events/payment-confirmed";
import { paymentReversedV1 } from "../../events/payment-reversed";
import { pixChargeRequest, portalPixOptionsResponse } from "../payments/portal-pix";
import { amendLoanRequest } from "./amend-loan";
import { createLoanRequest } from "./create-loan";
import { portalPrepaymentQuoteQuery, prepaymentQuoteQuery, prepaymentQuoteResponse } from "./prepayment-quote";
import { renegotiateLoanRequest } from "./renegotiate-loan";
import { simulateLoanRequest, simulateLoanResponse } from "./simulate-loan";
import { updateLoanRequest } from "./update-loan";

// RFC-006 §3.1, §3.10, §3.11, §3.14. Ids fictícios em UUID v7.
const id = (n: number): string => `01936f8e-7b2c-7cde-8f00-${String(n).padStart(12, "0")}`;
const terms = {
  principalCents: 1000000,
  monthlyInterestRateBps: 1000,
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2027-01-10",
};
const charges = { lateFeeBps: 200, lateInterestMonthlyBps: 100, gracePeriodDays: 0 };

describe("simulateLoanRequest with INTEREST_ONLY", () => {
  it("needs the fixed installment, no installment count and no base", () => {
    const ok = { ...terms, type: "INTEREST_ONLY", fixedInstallmentCents: 100000 };
    expect(simulateLoanRequest.safeParse(ok).success).toBe(true);
    expect(simulateLoanRequest.safeParse({ ...terms, type: "INTEREST_ONLY" }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...ok, installmentCount: 3 }).success).toBe(false);
  });

  it("needs the rate and refuses the installment-amount mode", () => {
    const ok = { ...terms, type: "INTEREST_ONLY", fixedInstallmentCents: 100000 };
    const noRate: Record<string, unknown> = { ...ok };
    delete noRate["monthlyInterestRateBps"];
    expect(simulateLoanRequest.safeParse(noRate).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...noRate, installmentAmountCents: 100000 }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...ok, installmentAmountCents: 100000 }).success).toBe(false);
  });

  it("refuses installment fields on the other types and requires the count", () => {
    const base = { ...terms, type: "INSTALLMENT", installmentCount: 6 };
    expect(simulateLoanRequest.safeParse(base).success).toBe(true);
    expect(simulateLoanRequest.safeParse({ ...base, installmentCount: undefined }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, fixedInstallmentCents: 1000 }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, type: "SINGLE_PAYMENT" }).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...base, type: "SINGLE_PAYMENT", installmentCount: 1 }).success).toBe(true);
  });
});

describe("createLoanRequest with INTEREST_ONLY", () => {
  const base = { personId: id(1), ...terms, ...charges, type: "INTEREST_ONLY", fixedInstallmentCents: 100000 };
  it("needs fixed installment and base, and no installment count (RN-C21)", () => {
    expect(createLoanRequest.safeParse({ ...base, interestBase: "BASE_DEBT" }).success).toBe(true);
    expect(createLoanRequest.safeParse(base).success).toBe(false);
    expect(createLoanRequest.safeParse({ ...base, interestBase: "OTHER" }).success).toBe(false);
    expect(createLoanRequest.safeParse({ ...base, interestBase: "BASE_DEBT", installmentCount: 6 }).success).toBe(
      false,
    );
  });
  it("refuses the base on an installment contract", () => {
    const installment = { personId: id(1), ...terms, ...charges, type: "INSTALLMENT", installmentCount: 6 };
    expect(createLoanRequest.safeParse(installment).success).toBe(true);
    expect(createLoanRequest.safeParse({ ...installment, interestBase: "BASE_DEBT" }).success).toBe(false);
  });
});

describe("renegotiateLoanRequest with a type", () => {
  const base = { firstDueDate: "2027-01-15" };
  it("accepts INTEREST_ONLY with fixed installment and base", () => {
    const ok = { ...base, type: "INTEREST_ONLY", fixedInstallmentCents: 50000, interestBase: "CURRENT_BALANCE" };
    expect(renegotiateLoanRequest.safeParse(ok).success).toBe(true);
    expect(renegotiateLoanRequest.safeParse({ ...base, type: "INTEREST_ONLY" }).success).toBe(false);
  });
  it("inherits the rate of the origin contract on INTEREST_ONLY", () => {
    const ok = { ...base, type: "INTEREST_ONLY", fixedInstallmentCents: 50000, interestBase: "BASE_DEBT" };
    expect(renegotiateLoanRequest.safeParse({ ...ok, monthlyInterestRateBps: 900 }).success).toBe(true);
  });
  it("refuses interest fields without INTEREST_ONLY", () => {
    expect(renegotiateLoanRequest.safeParse({ ...base, type: "INSTALLMENT", interestBase: "BASE_DEBT" }).success).toBe(
      false,
    );
    expect(renegotiateLoanRequest.safeParse({ ...base, fixedInstallmentCents: 100 }).success).toBe(false);
    expect(renegotiateLoanRequest.safeParse({ ...base, type: "INSTALLMENT" }).success).toBe(true);
  });
});

describe("prepayment quote contracts", () => {
  const summary = {
    unscheduledPrincipalCents: 500000,
    nextInterestCents: 50000,
    nextAmortizationCents: 50000,
    remainingInstallments: 8,
    payoffDate: "2027-10-10",
    futureInterestCents: 228500,
  };
  const quote = {
    date: "2027-01-25",
    amountCents: 500000,
    toInstallmentsCents: 0,
    prepaymentPrincipalCents: 500000,
    effectiveFromDueDate: "2027-03-10",
    before: { ...summary, remainingInstallments: null, payoffDate: null, futureInterestCents: null },
    after: summary,
  };
  it("parses the query amount from text and accepts an optional date", () => {
    expect(prepaymentQuoteQuery.parse({ amountCents: "500000" })).toEqual({ amountCents: 500000 });
    expect(prepaymentQuoteQuery.parse({ amountCents: "5", date: "2027-01-25" }).date).toBe("2027-01-25");
    for (const amountCents of ["", "0", "-5", "1.5", "abc", "1234567890123"]) {
      expect(prepaymentQuoteQuery.safeParse({ amountCents }).success).toBe(false);
    }
    expect(portalPrepaymentQuoteQuery.safeParse({ amountCents: "100" }).success).toBe(true);
    expect(portalPrepaymentQuoteQuery.safeParse({ amountCents: "100", date: "2027-01-25" }).success).toBe(false);
  });
  it("accepts the quote with shortcuts and refuses fractional money", () => {
    const shortcuts = { halfCents: 500000, payoffCents: 1000000, finishIn6Cents: 564500, finishIn12Cents: 318500 };
    expect(prepaymentQuoteResponse.safeParse({ ...quote, shortcuts }).success).toBe(true);
    expect(prepaymentQuoteResponse.safeParse({ ...quote, shortcuts: { ...shortcuts, halfCents: 1.5 } }).success).toBe(
      false,
    );
  });
});

describe("simulateLoanResponse openEnded block", () => {
  const line = { number: 1, dueDate: "2027-01-10", principalCents: 0, interestCents: 100000, totalCents: 100000 };
  const projection = {
    installments: [line],
    installmentCount: null,
    totalInterestCents: null,
    payoffDate: null,
    endless: true,
    truncated: false,
  };
  it("accepts A and B side by side", () => {
    const body = {
      interestCents: 100000,
      totalCents: 100000,
      installmentAmountCents: 100000,
      periodRateBps: 1000,
      schedule: [line],
      openEnded: {
        firstPeriodInterestCents: 100000,
        projections: { CURRENT_BALANCE: projection, BASE_DEBT: projection },
      },
    };
    expect(simulateLoanResponse.safeParse(body).success).toBe(true);
  });
});

describe("events with prepaymentPrincipalCents (RFC-006 §3.11, OE-19)", () => {
  const confirmed = {
    paymentId: id(1),
    loanId: id(2),
    personId: id(3),
    accountId: id(4),
    paidAt: "2027-01-25",
    amountCents: 500000,
    allocations: [],
    prepaymentPrincipalCents: 500000,
    isRecovery: false,
  };
  const envelope = (type: string, payload: object) => ({
    id: id(7),
    type,
    version: 1,
    occurredAt: "2027-01-25T12:00:00-03:00",
    aggregateId: id(2),
    payload,
  });

  it("accepts an all-prepayment payment with an empty allocation list", () => {
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", confirmed)).success).toBe(true);
  });
  it("accepts allocations plus prepayment and refuses sums that do not match or an empty payment", () => {
    const mixed = {
      ...confirmed,
      amountCents: 150000,
      prepaymentPrincipalCents: 50000,
      allocations: [{ installmentId: id(9), lateChargesCents: 0, interestCents: 100000, principalCents: 0 }],
    };
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", mixed)).success).toBe(true);
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", { ...mixed, amountCents: 150001 })).success).toBe(
      false,
    );
    expect(
      paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", { ...confirmed, prepaymentPrincipalCents: 0 })).success,
    ).toBe(false);
    const without = { ...confirmed, prepaymentPrincipalCents: undefined };
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", without)).success).toBe(false);
  });
  it("PaymentReversed mirrors the field", () => {
    const reversed = {
      paymentId: id(1),
      loanId: id(2),
      accountId: id(4),
      amountCents: 500000,
      allocations: [],
      prepaymentPrincipalCents: 500000,
      reason: "valor errado",
    };
    expect(paymentReversedV1.safeParse(envelope("PaymentReversed", reversed)).success).toBe(true);
    expect(paymentReversedV1.safeParse(envelope("PaymentReversed", { ...reversed, amountCents: 1 })).success).toBe(
      false,
    );
  });
});

describe("portal prepayment", () => {
  it("OE-26: PREPAYMENT carries amountCents and the others do not", () => {
    expect(pixChargeRequest.safeParse({ option: "PREPAYMENT", amountCents: 100 }).success).toBe(true);
    expect(pixChargeRequest.safeParse({ option: "PREPAYMENT" }).success).toBe(false);
    expect(pixChargeRequest.safeParse({ option: "NEXT_INSTALLMENT", amountCents: 100 }).success).toBe(false);
    expect(pixChargeRequest.safeParse({ option: "OVERDUE_TOTAL" }).success).toBe(true);
  });
  it("exposes the prepayment range or null", () => {
    const base = { options: [], pendingNotice: false };
    expect(portalPixOptionsResponse.safeParse({ ...base, prepayment: { minCents: 1, maxCents: 99 } }).success).toBe(
      true,
    );
    expect(portalPixOptionsResponse.safeParse({ ...base, prepayment: { minCents: 0, maxCents: 99 } }).success).toBe(
      false,
    );
  });
});

describe("updateLoanRequest and amendLoanRequest with INTEREST_ONLY", () => {
  it("refuse the installment-amount mode together with INTEREST_ONLY", () => {
    for (const schema of [updateLoanRequest, amendLoanRequest]) {
      expect(schema.safeParse({ type: "INTEREST_ONLY", fixedInstallmentCents: 50000 }).success).toBe(true);
      expect(schema.safeParse({ type: "INTEREST_ONLY", installmentAmountCents: 50000 }).success).toBe(false);
      expect(schema.safeParse({ type: "INSTALLMENT", installmentAmountCents: 50000 }).success).toBe(true);
    }
  });
});
