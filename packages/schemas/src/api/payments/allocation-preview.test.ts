import { describe, expect, it } from "vitest";
import { allocationPreviewRequest, allocationPreviewResponse } from "./allocation-preview";

const LOAN = "01936f8e-7b2c-7cde-8f00-000000000011";

const preview = {
  loanId: LOAN,
  loanStatus: "ACTIVE",
  paidAt: "2026-11-20",
  amountCents: 150000,
  deferred: false,
  isRecovery: false,
  allocations: [
    {
      installmentNumber: 1,
      dueDate: "2026-09-20",
      lateChargesCents: 6000,
      interestCents: 20000,
      principalCents: 100000,
      installmentStatusAfter: "PAID",
    },
    {
      installmentNumber: 2,
      dueDate: "2026-10-20",
      lateChargesCents: 4500,
      interestCents: 19500,
      principalCents: 0,
      installmentStatusAfter: "PARTIAL",
    },
  ],
  totals: { lateChargesCents: 10500, interestCents: 39500, principalCents: 100000 },
  outstandingBeforeCents: 613500,
  outstandingAfterCents: 463500,
  paysOff: false,
  prepaymentPrincipalCents: 0,
  autoPrepayment: false,
  discountCents: 0,
  discountAllocations: [],
  totalDueCents: 613500,
  maxDiscountCents: 150000,
};

describe("allocationPreviewResponse (E11-F01, A12 to A14)", () => {
  it("C18 (A14): rejects totals that do not add up to amountCents", () => {
    const short = { ...preview, totals: { ...preview.totals, principalCents: 99999 } };
    const over = { ...preview, totals: { ...preview.totals, lateChargesCents: 10501 } };
    expect(allocationPreviewResponse.safeParse(short).success).toBe(false);
    expect(allocationPreviewResponse.safeParse(over).success).toBe(false);
  });

  it("C18 (A4): rejects allocations that do not add up to the totals", () => {
    const first = { ...preview.allocations[0], principalCents: 99000 };
    const broken = { ...preview, allocations: [first, preview.allocations[1]] };
    expect(allocationPreviewResponse.safeParse(broken).success).toBe(false);
  });

  it("RF-24: accepts a discount that adds up to discountAllocations and refuses one that does not", () => {
    const row = { installmentNumber: 2, dueDate: "2026-10-20", lateChargesCents: 500, interestCents: 19500 };
    const discounted = { ...preview, discountCents: 20000, discountAllocations: [row] };
    expect(allocationPreviewResponse.safeParse(discounted).success).toBe(true);
    expect(allocationPreviewResponse.safeParse({ ...discounted, discountCents: 20001 }).success).toBe(false);
  });
});

describe("allocationPreviewRequest: discount", () => {
  const request = { loanId: LOAN, amountCents: 100, paidAt: "2026-11-20" };

  it("accepts an optional positive discountCents and refuses zero, negative and fractional", () => {
    expect(allocationPreviewRequest.safeParse(request).success).toBe(true);
    expect(allocationPreviewRequest.safeParse({ ...request, discountCents: 5 }).success).toBe(true);
    for (const discountCents of [0, -1, 1.5]) {
      expect(allocationPreviewRequest.safeParse({ ...request, discountCents }).success).toBe(false);
    }
  });
});
