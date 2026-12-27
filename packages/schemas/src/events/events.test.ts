import { describe, expect, it } from "vitest";
import { paymentConfirmedV1 } from "./payment-confirmed";
import { paymentReversedV1 } from "./payment-reversed";

// RFC-004 §7. Ids fictícios em UUID v7.
const id = (n: number): string => `01936f8e-7b2c-7cde-8f00-${String(n).padStart(12, "0")}`;
const allocation = { installmentId: id(9), lateChargesCents: 2500, interestCents: 20000, principalCents: 80000 };

function envelope(type: string, payload: unknown): Record<string, unknown> {
  return { id: id(100), type, version: 1, occurredAt: "2026-11-14T15:30:00-03:00", aggregateId: id(2), payload };
}

describe("discount (RFC-007 §3.7)", () => {
  const discountAllocation = { installmentId: id(9), lateChargesCents: 1000, interestCents: 20000 };
  const confirmed = {
    paymentId: id(1),
    loanId: id(2),
    personId: id(3),
    accountId: id(4),
    paidAt: "2027-02-16",
    amountCents: 102500,
    allocations: [allocation],
    isRecovery: false,
  };
  const reversed = {
    paymentId: id(1),
    loanId: id(2),
    accountId: id(4),
    amountCents: 102500,
    allocations: [allocation],
    reason: "x",
  };

  it("accepts the discount fields when they add up, in both events", () => {
    const discount = { discountCents: 21000, discountAllocations: [discountAllocation] };
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", { ...confirmed, ...discount })).success).toBe(
      true,
    );
    expect(paymentReversedV1.safeParse(envelope("PaymentReversed", { ...reversed, ...discount })).success).toBe(true);
  });

  it("refuses discountAllocations that do not sum to discountCents, in both events", () => {
    const discount = { discountCents: 21001, discountAllocations: [discountAllocation] };
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", { ...confirmed, ...discount })).success).toBe(
      false,
    );
    expect(paymentReversedV1.safeParse(envelope("PaymentReversed", { ...reversed, ...discount })).success).toBe(false);
  });

  it("refuses one discount field without the other", () => {
    const onlyCents = { ...confirmed, discountCents: 21000 };
    const onlyAllocations = { ...confirmed, discountAllocations: [discountAllocation] };
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", onlyCents)).success).toBe(false);
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", onlyAllocations)).success).toBe(false);
  });

  it("refuses a zero discount and an empty discount allocation list", () => {
    const zero = { ...confirmed, discountCents: 0, discountAllocations: [] };
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", zero)).success).toBe(false);
  });
});

describe("allocations", () => {
  it("PaymentConfirmed: allocations must sum to amountCents (RN-T03)", () => {
    const payload = {
      paymentId: id(1),
      loanId: id(2),
      personId: id(3),
      accountId: id(4),
      paidAt: "2027-02-16",
      amountCents: 102501,
      allocations: [allocation],
      isRecovery: false,
    };
    expect(paymentConfirmedV1.safeParse(envelope("PaymentConfirmed", payload)).success).toBe(false);
  });

  it("PaymentReversed: allocations must sum to amountCents (RN-T03)", () => {
    const payload = {
      paymentId: id(1),
      loanId: id(2),
      accountId: id(4),
      amountCents: 100000,
      allocations: [allocation],
      reason: "x",
    };
    expect(paymentReversedV1.safeParse(envelope("PaymentReversed", payload)).success).toBe(false);
  });
});
