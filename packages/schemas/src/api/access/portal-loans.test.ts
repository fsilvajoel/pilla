import { describe, expect, it } from "vitest";
import { portalLoanDetailResponse, portalLoanListResponse } from "./portal-loans";

const ID = "0190f3a2-7b1c-7d4e-8a5b-1c2d3e4f5a6b";

const installment = {
  number: 1,
  dueDate: "2026-12-14",
  amountCents: 115000,
  paidCents: 115000,
  lateChargesCents: 0,
  status: "PAID",
};
const payment = { paidAt: "2026-12-13", amountCents: 115000, method: "PIX" };
// RFC-004 §5: contrato 2026-0012, saldo 4.600,00, completado com id, situation e lateChargesCents.
const detail = {
  id: ID,
  loanNumber: "2026-0012",
  situation: "CURRENT",
  principalCents: 500000,
  totalCents: 575000,
  paidCents: 115000,
  discountCents: 0,
  outstandingCents: 460000,
  lateChargesCents: 0,
  nextInstallment: { number: 2, dueDate: "2027-01-14", amountCents: 115000 },
  installments: [installment, { ...installment, number: 2, dueDate: "2027-01-14", paidCents: 0, status: "OPEN" }],
  payments: [payment],
  openEnded: null,
};
const listItem = {
  id: ID,
  loanNumber: "2026-0012",
  principalCents: 500000,
  outstandingCents: 460000,
  situation: "CURRENT",
  nextDueDate: "2027-01-14",
};

const LEAKS = [
  "personId",
  "personName",
  "cpf",
  "internalNotes",
  "monthlyInterestRateBps",
  "lateFeeBps",
  "accountId",
  "paymentId",
  "pixEndToEndId",
  "receipt",
  "originType",
];

describe("portalLoanDetailResponse", () => {
  it.each(LEAKS)("A3: rejects the extra key %s at every level", (key) => {
    const extra = { [key]: "x" };
    expect(portalLoanDetailResponse.safeParse({ ...detail, ...extra }).success).toBe(false);
    expect(
      portalLoanDetailResponse.safeParse({ ...detail, installments: [{ ...installment, ...extra }] }).success,
    ).toBe(false);
    expect(portalLoanDetailResponse.safeParse({ ...detail, payments: [{ ...payment, ...extra }] }).success).toBe(false);
    expect(
      portalLoanDetailResponse.safeParse({ ...detail, nextInstallment: { ...detail.nextInstallment, ...extra } })
        .success,
    ).toBe(false);
  });
});

describe("portalLoanListResponse", () => {
  it.each(LEAKS)("A3: rejects the extra key %s in the item and at the top", (key) => {
    const extra = { [key]: "x" };
    expect(portalLoanListResponse.safeParse({ items: [{ ...listItem, ...extra }] }).success).toBe(false);
    expect(portalLoanListResponse.safeParse({ items: [], ...extra }).success).toBe(false);
  });
});
