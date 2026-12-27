import { describe, expect, it } from "vitest";
import { createPaymentRequest } from "./create-payment";

const LOAN = "01936f8e-7b2c-7cde-8f00-000000000002";
const ACCOUNT = "01936f8e-7b2c-7cde-8f00-000000000003";

const payment = { loanId: LOAN, accountId: ACCOUNT, paidAt: "2026-11-20", amountCents: 115000, method: "PIX" };

describe("createPaymentRequest: discount (RF-24, RN-D06, D-11)", () => {
  const discount = { discountCents: 20000, discountReason: "Quitação antecipada combinada com o cliente" };

  it("accepts a discount with its reason and trims the reason", () => {
    const parsed = createPaymentRequest.safeParse({ ...payment, ...discount, discountReason: "  motivo  " });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.discountReason).toBe("motivo");
  });

  it("refuses discountCents without a reason and a reason without discountCents", () => {
    expect(createPaymentRequest.safeParse({ ...payment, discountCents: 20000 }).success).toBe(false);
    expect(createPaymentRequest.safeParse({ ...payment, discountReason: "motivo" }).success).toBe(false);
  });

  it.each([0, -1, 1.5, "100"])("refuses discountCents = %j", (discountCents) => {
    expect(createPaymentRequest.safeParse({ ...payment, ...discount, discountCents }).success).toBe(false);
  });

  it.each(["", "   ", "x".repeat(201)])("refuses the reason %j", (discountReason) => {
    expect(createPaymentRequest.safeParse({ ...payment, ...discount, discountReason }).success).toBe(false);
  });
});
