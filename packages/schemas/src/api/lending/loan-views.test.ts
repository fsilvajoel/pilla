import { describe, expect, it } from "vitest";
import { loanDetailResponse, loanListResponse } from "./loan-views";

const id = "01936f8e-7b2c-7cde-8f00-000000000002";
const item = {
  id,
  loanNumber: "2026-0012",
  personName: "Maria da Silva",
  type: "INSTALLMENT",
  principalCents: 500000,
  outstandingCents: 460000,
  status: "ACTIVE",
  standing: "CURRENT",
  nextDueDate: "2027-02-14",
};
const detail = {
  id,
  loanNumber: "2026-0012",
  personId: "01936f8e-7b2c-7cde-8f00-000000000001",
  personName: "Maria da Silva",
  type: "INSTALLMENT",
  status: "ACTIVE",
  version: 2,
  originLoanId: null,
  standing: "CURRENT",
  principalCents: 500000,
  monthlyInterestRateBps: 633,
  installmentCount: 6,
  fixedInstallmentCents: null,
  interestBase: null,
  openEnded: null,
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2026-12-14",
  contractedAt: "2026-11-14",
  disbursedAt: "2026-11-14",
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 0,
  installmentAmountCents: null,
  roundingStepCents: 500,
  totalCents: 690000,
  interestCents: 190000,
  paidCents: 230000,
  discountCents: 0,
  outstandingCents: 460000,
  installments: [
    {
      number: 1,
      dueDate: "2026-12-14",
      totalCents: 115000,
      paidCents: 115000,
      openCents: 0,
      lateChargesCents: 0,
      lateChargesPaidCents: 0,
      lateChargesChargedCents: 0,
      status: "PAID",
    },
  ],
};

describe("loan views (E10-F05, A10)", () => {
  it("accepts a fixed installment amount, in cents", () => {
    expect(loanDetailResponse.safeParse({ ...detail, installmentAmountCents: 115000 }).success).toBe(true);
    expect(loanDetailResponse.safeParse({ ...detail, installmentAmountCents: 0 }).success).toBe(false);
  });

  it("C17 (A10): accepts a list page and a detail made of integers, with null outside ACTIVE", () => {
    const draft = { ...item, status: "DRAFT", standing: null, nextDueDate: null };
    expect(loanListResponse.safeParse({ items: [item, draft], nextCursor: null }).success).toBe(true);
    expect(loanDetailResponse.safeParse(detail).success).toBe(true);
  });

  it("C18 (A10): rejects fractional money, an unknown status and an unknown key", () => {
    expect(loanListResponse.safeParse({ items: [{ ...item, outstandingCents: 10.5 }], nextCursor: null }).success).toBe(
      false,
    );
    expect(loanListResponse.safeParse({ items: [{ ...item, status: "LOST" }], nextCursor: null }).success).toBe(false);
    expect(loanListResponse.safeParse({ items: [], nextCursor: null, extra: 1 }).success).toBe(false);
    expect(loanDetailResponse.safeParse({ ...detail, paidCents: 1.5 }).success).toBe(false);
    const late = { ...detail.installments[0], lateChargesCents: 0.5 };
    expect(loanDetailResponse.safeParse({ ...detail, installments: [late] }).success).toBe(false);
  });

  it("C1 (A1, E10-F11): the detail requires version as a positive integer, refusing text, fractions, zero and absence", () => {
    expect(loanDetailResponse.safeParse(detail).success).toBe(true);
    expect(loanDetailResponse.safeParse({ ...detail, version: "2" }).success).toBe(false);
    expect(loanDetailResponse.safeParse({ ...detail, version: 1.5 }).success).toBe(false);
    expect(loanDetailResponse.safeParse({ ...detail, version: 0 }).success).toBe(false);
    const withoutVersion: Record<string, unknown> = { ...detail };
    delete withoutVersion["version"];
    expect(loanDetailResponse.safeParse(withoutVersion).success).toBe(false);
  });

  it("DEF-011: the detail carries originLoanId, null or an id, and refuses its absence", () => {
    expect(loanDetailResponse.safeParse({ ...detail, originLoanId: id }).success).toBe(true);
    expect(loanDetailResponse.safeParse({ ...detail, originLoanId: "x" }).success).toBe(false);
    const withoutOrigin: Record<string, unknown> = { ...detail };
    delete withoutOrigin["originLoanId"];
    expect(loanDetailResponse.safeParse(withoutOrigin).success).toBe(false);
  });
});
