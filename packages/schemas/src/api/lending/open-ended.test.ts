import { describe, expect, it } from "vitest";
import { paymentConfirmedV1 } from "../../events/payment-confirmed";
import { pixChargeRequest } from "../payments/portal-pix";

// RFC-006 §3.1, §3.10, §3.11, §3.14. Ids fictícios em UUID v7.
const id = (n: number): string => `01936f8e-7b2c-7cde-8f00-${String(n).padStart(12, "0")}`;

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
});

describe("portal prepayment", () => {
  it("OE-26: PREPAYMENT carries amountCents and the others do not", () => {
    expect(pixChargeRequest.safeParse({ option: "PREPAYMENT", amountCents: 100 }).success).toBe(true);
    expect(pixChargeRequest.safeParse({ option: "PREPAYMENT" }).success).toBe(false);
    expect(pixChargeRequest.safeParse({ option: "NEXT_INSTALLMENT", amountCents: 100 }).success).toBe(false);
    expect(pixChargeRequest.safeParse({ option: "OVERDUE_TOTAL" }).success).toBe(true);
  });
});
