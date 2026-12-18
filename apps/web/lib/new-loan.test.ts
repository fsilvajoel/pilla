import { describe, expect, it } from "vitest";
import { MoneyError } from "@pilla/finance";
import { ZodError } from "zod";
import type { DefaultTermsResponse } from "@pilla/schemas";
import type { NewLoanFormValues } from "./new-loan";
import { normalizeDecimalText } from "@pilla/schemas";
import { describeNewLoanError, newLoanFormDefaults, toCreateLoanRequest } from "./new-loan";

const mockDefaultTerms: DefaultTermsResponse = {
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 0,
  suggestedMonthlyRateBps: 633,
  roundingStepCents: 500,
};

describe("new loan form", () => {
  const example: NewLoanFormValues = {
    amount: "5.000,00",
    monthlyRate: "6,33",
    installmentCount: "6",
    type: "INSTALLMENT",
    fixedInstallment: "",
    interestBase: "CURRENT_BALANCE",
    frequency: "MONTHLY",
    firstDueDate: "2026-12-14",
    personId: "01936f8e-7b2c-7cde-8f00-000000000001",
    lateFee: "2,00",
    lateInterest: "1,00",
    gracePeriodDays: "0",
    internalNotes: "",
  };
  const request = {
    personId: "01936f8e-7b2c-7cde-8f00-000000000001",
    type: "INSTALLMENT",
    principalCents: 500000,
    monthlyInterestRateBps: 633,
    installmentCount: 6,
    frequency: { unit: "MONTH", interval: 1 },
    firstDueDate: "2026-12-14",
    lateFeeBps: 200,
    lateInterestMonthlyBps: 100,
    gracePeriodDays: 0,
  };

  it("fills the default terms", () => {
    expect(newLoanFormDefaults(mockDefaultTerms)).toStrictEqual({
      amount: "",
      monthlyRate: "6,33",
      pricing: "RATE",
      installmentAmount: "",
      installmentCount: "",
      type: "INSTALLMENT",
      fixedInstallment: "",
      prepaymentAmount: "",
      prepaymentMode: "EVERY",
      prepaymentEvery: "",
      prepaymentPositions: "",
      referenceRate: "",
      interestBase: "CURRENT_BALANCE",
      frequency: "MONTHLY",
      firstDueDate: "",
      personId: "",
      lateFee: "2,00",
      lateInterest: "1,00",
      gracePeriodDays: "0",
      internalNotes: "",
    });
  });

  it("by installment amount sends the amount and no rate", () => {
    const noRate: Record<string, unknown> = { ...request };
    delete noRate["monthlyInterestRateBps"];
    expect(
      toCreateLoanRequest({
        ...example,
        amount: "3.000,00",
        pricing: "INSTALLMENT",
        installmentAmount: "1.000,00",
        installmentCount: "4",
        firstDueDate: "2026-09-10",
      }),
    ).toStrictEqual({
      ...noRate,
      principalCents: 300000,
      installmentAmountCents: 100000,
      installmentCount: 4,
      firstDueDate: "2026-09-10",
    });
  });

  it("names the installment amount when the API-side validation fails on it", () => {
    const error = new ZodError([{ code: "custom", path: ["installmentAmountCents"], message: "x" }]);
    expect(describeNewLoanError(error)).toBe("Confira o valor da parcela.");
  });

  it("builds the RFC-004 example", () => {
    expect(toCreateLoanRequest(example)).toStrictEqual(request);
  });

  it("keeps the internal notes", () => {
    expect(toCreateLoanRequest({ ...example, internalNotes: "cliente antigo" })).toStrictEqual({
      ...request,
      internalNotes: "cliente antigo",
    });
    expect(toCreateLoanRequest(example)).toStrictEqual(request);
  });

  it("rejects bad input", () => {
    expect(() => toCreateLoanRequest({ ...example, personId: "" })).toThrow(ZodError);
    expect(() => toCreateLoanRequest({ ...example, lateFee: "abc" })).toThrow(MoneyError);
    expect(() => toCreateLoanRequest({ ...example, lateFee: "1,234.56" })).toThrow(MoneyError);
    expect(() => toCreateLoanRequest({ ...example, installmentCount: "" })).toThrow();
  });

  it("accepts values typed without decimals (DEF-013)", () => {
    const typed: NewLoanFormValues = {
      ...example,
      amount: "5000",
      monthlyRate: "6",
      lateFee: "2",
      lateInterest: "1",
      installmentCount: " 6 ",
    };
    expect(toCreateLoanRequest(typed)).toStrictEqual({ ...request, monthlyInterestRateBps: 600 });
    expect(toCreateLoanRequest({ ...example, amount: "5.000", monthlyRate: "6,5" })).toStrictEqual({
      ...request,
      monthlyInterestRateBps: 650,
    });
  });

  it("normalizes decimal text without loosening the format", () => {
    expect(normalizeDecimalText("5000")).toBe("5000,00");
    expect(normalizeDecimalText("5.000")).toBe("5.000,00");
    expect(normalizeDecimalText("6,5")).toBe("6,50");
    expect(normalizeDecimalText("6.5")).toBe("6,50");
    expect(normalizeDecimalText("1.234,56")).toBe("1.234,56");
    expect(normalizeDecimalText("1,234.56")).toBe("1,234.56");
    expect(normalizeDecimalText("abc")).toBe("abc");
  });

  it("tells which field to check", () => {
    let personError: unknown;
    try {
      toCreateLoanRequest({ ...example, personId: "" });
    } catch (error) {
      personError = error;
    }
    expect(describeNewLoanError(personError)).toBe("Confira o cliente.");
    expect(describeNewLoanError(new MoneyError("x"))).toMatch(/formato inválido/);
    expect(describeNewLoanError(new Error("x"))).toBe("Confira os campos do contrato.");
  });

  it("builds an interest-only loan with the chosen base", () => {
    const open: NewLoanFormValues = {
      ...example,
      type: "INTEREST_ONLY",
      installmentCount: "",
      fixedInstallment: "600,00",
      interestBase: "BASE_DEBT",
    };
    expect(toCreateLoanRequest(open)).toMatchObject({
      type: "INTEREST_ONLY",
      fixedInstallmentCents: 60000,
      interestBase: "BASE_DEBT",
    });
    expect(toCreateLoanRequest({ ...open, interestBase: undefined })).toMatchObject({
      interestBase: "CURRENT_BALANCE",
    });
  });
});

describe("new loan: parcelado com reforços programados", () => {
  it("monta o POST /loans sem taxa e com o reforço a cada N meses", () => {
    const request = toCreateLoanRequest({
      ...newLoanFormDefaults({
        lateFeeBps: 200,
        lateInterestMonthlyBps: 100,
        gracePeriodDays: 0,
        suggestedMonthlyRateBps: 633,
        roundingStepCents: 500,
      }),
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      personId: "01936f8e-7b2c-7cde-8f00-000000000001",
      amount: "10000",
      installmentCount: "6",
      fixedInstallment: "2000",
      prepaymentAmount: "1.330,00",
      prepaymentEvery: "2",
      firstDueDate: "2026-12-20",
    });
    expect(request).toMatchObject({
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      principalCents: 1000000,
      installmentCount: 6,
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentEveryPeriods: 2,
      lateFeeBps: 200,
    });
    expect(request.monthlyInterestRateBps).toBeUndefined();
    expect(request.prepaymentPositions).toBeUndefined();
  });
});
