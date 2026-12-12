import { describe, expect, it } from "vitest";
import { MoneyError } from "@pilla/finance";
import { ZodError } from "zod";
import type { PaymentFormValues } from "./payment-draft";
import { checkDiscount, toPaymentDraft } from "./payment-draft";

describe("toPaymentDraft", () => {
  const loanId = "01936f8e-7b2c-7cde-8f00-000000000002";
  const example: PaymentFormValues = {
    accountId: "01936f8e-7b2c-7cde-8f00-000000000003",
    paidAt: "2026-12-13",
    amount: "1.150,00",
    method: "PIX",
  };

  it("builds the RFC-004 payment", () => {
    expect(toPaymentDraft(loanId, example)).toStrictEqual({
      loanId: "01936f8e-7b2c-7cde-8f00-000000000002",
      accountId: "01936f8e-7b2c-7cde-8f00-000000000003",
      paidAt: "2026-12-13",
      amountCents: 115000,
      method: "PIX",
    });
  });

  it("accepts the four methods", () => {
    const base = {
      loanId: "01936f8e-7b2c-7cde-8f00-000000000002",
      accountId: "01936f8e-7b2c-7cde-8f00-000000000003",
      paidAt: "2026-12-13",
      amountCents: 115000,
    };

    expect(toPaymentDraft(loanId, { ...example, method: "PIX" })).toStrictEqual({ ...base, method: "PIX" });
    expect(toPaymentDraft(loanId, { ...example, method: "BOLETO" })).toStrictEqual({ ...base, method: "BOLETO" });
    expect(toPaymentDraft(loanId, { ...example, method: "CASH" })).toStrictEqual({ ...base, method: "CASH" });
    expect(toPaymentDraft(loanId, { ...example, method: "BANK_TRANSFER" })).toStrictEqual({
      ...base,
      method: "BANK_TRANSFER",
    });
  });

  it("rejects an amount with garbage", () => {
    expect(() => toPaymentDraft(loanId, { ...example, amount: "abc" })).toThrow(MoneyError);
    expect(() => toPaymentDraft(loanId, { ...example, amount: "1,234.56" })).toThrow(MoneyError);
    expect(() => toPaymentDraft(loanId, { ...example, amount: "0,00" })).toThrow(ZodError);
    expect(() => toPaymentDraft(loanId, { ...example, amount: "-5,00" })).toThrow(ZodError);
  });

  it("rejects a bad date, account and loan", () => {
    expect(() => toPaymentDraft(loanId, { ...example, paidAt: "2026-02-30" })).toThrow(ZodError);
    expect(() => toPaymentDraft(loanId, { ...example, accountId: "" })).toThrow(ZodError);
    expect(() => toPaymentDraft("abc", example)).toThrow(ZodError);
  });

  it("does not limit the date nor the amount", () => {
    expect(toPaymentDraft(loanId, { ...example, paidAt: "2099-01-01" }).paidAt).toBe("2099-01-01");
    expect(toPaymentDraft(loanId, { ...example, paidAt: "2000-01-01" }).paidAt).toBe("2000-01-01");
    expect(toPaymentDraft(loanId, { ...example, amount: "90.000.000,00" }).amountCents).toBe(9000000000);
  });
});

describe("toPaymentDraft with a discount (RF-24)", () => {
  const loanId = "01936f8e-7b2c-7cde-8f00-000000000002";
  const base: PaymentFormValues = {
    accountId: "01936f8e-7b2c-7cde-8f00-000000000003",
    paidAt: "2026-12-13",
    amount: "3.900,00",
    method: "PIX",
    giveDiscount: true,
    discount: "100,00",
    discountReason: "  Quitação combinada  ",
  };

  it("adds the discount in cents and the trimmed reason", () => {
    expect(toPaymentDraft(loanId, base)).toMatchObject({
      amountCents: 390000,
      discountCents: 10000,
      discountReason: "Quitação combinada",
    });
  });

  it("ignores the discount fields when the box is unchecked", () => {
    const draft = toPaymentDraft(loanId, { ...base, giveDiscount: false });
    expect(draft).not.toHaveProperty("discountCents");
    expect(draft).not.toHaveProperty("discountReason");
  });

  it("refuses a blank reason and an unreadable discount", () => {
    expect(() => toPaymentDraft(loanId, { ...base, discountReason: "   " })).toThrow(ZodError);
    expect(() => toPaymentDraft(loanId, { ...base, discountReason: undefined })).toThrow(ZodError);
    expect(() => toPaymentDraft(loanId, { ...base, discount: "abc" })).toThrow(MoneyError);
    expect(() => toPaymentDraft(loanId, { ...base, discount: undefined })).toThrow();
  });
});

describe("checkDiscount (RN-D01 to RN-D03)", () => {
  it("accepts a discount up to the ceiling and returns the amount to pay", () => {
    expect(checkDiscount(433334, 65000, "650,00")).toStrictEqual({
      ok: true,
      discountCents: 65000,
      amountCents: 368334,
    });
  });

  it("is not an error while the field is empty", () => {
    expect(checkDiscount(433334, 65000, "  ")).toStrictEqual({ ok: false, message: null });
  });

  it("asks for a valid value when the text is unreadable or not positive", () => {
    const message = "Informe o desconto em reais, ex.: 100,00.";
    expect(checkDiscount(433334, 65000, "abc")).toStrictEqual({ ok: false, message });
    expect(checkDiscount(433334, 65000, "0,00")).toStrictEqual({ ok: false, message });
  });

  it("refuses a discount above the ceiling with the ceiling in the message", () => {
    expect(checkDiscount(433334, 65000, "650,01")).toStrictEqual({
      ok: false,
      message: "O desconto não pode passar de R$ 650,00 (juros + encargos).",
    });
  });
});
