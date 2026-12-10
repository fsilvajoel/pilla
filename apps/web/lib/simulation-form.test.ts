import { describe, expect, it } from "vitest";
import { MoneyError } from "@pilla/finance";
import { ZodError } from "zod";
import type { SimulationFormValues } from "./simulation-form";
import { FormInputError, impliedRateText, normalizeSimulationValues, toSimulateRequest } from "./simulation-form";

describe("toSimulateRequest", () => {
  const rfcForm: SimulationFormValues = {
    amount: "5.000,00",
    monthlyRate: "6,33",
    installmentCount: "6",
    frequency: "MONTHLY",
    firstDueDate: "2026-12-14",
  };

  it("C5 (A4): RFC-004 §5 form gives expected SimulateLoanRequest", () => {
    const result = toSimulateRequest(rfcForm);
    expect(result).toEqual({
      type: "INSTALLMENT",
      principalCents: 500000,
      monthlyInterestRateBps: 633,
      installmentCount: 6,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-14",
    });
  });

  const ca11Form: SimulationFormValues = {
    amount: "1.000,00",
    monthlyRate: "10,00",
    installmentCount: "4",
    frequency: "WEEKLY",
    firstDueDate: "2026-11-21",
  };

  it("C5 (A4): CA-11 form gives expected SimulateLoanRequest", () => {
    const result = toSimulateRequest(ca11Form);
    expect(result).toEqual({
      type: "INSTALLMENT",
      principalCents: 100000,
      monthlyInterestRateBps: 1000,
      installmentCount: 4,
      frequency: { unit: "DAY", interval: 7 },
      firstDueDate: "2026-11-21",
    });
  });

  it("C6 (A4): amount with garbage '1,234.56' throws MoneyError", () => {
    const badForm: SimulationFormValues = {
      ...rfcForm,
      amount: "1,234.56",
    };
    expect(() => toSimulateRequest(badForm)).toThrow(MoneyError);
  });

  it("C6 (A4): installmentCount zero throws ZodError", () => {
    const badForm: SimulationFormValues = {
      ...rfcForm,
      installmentCount: "0",
    };
    expect(() => toSimulateRequest(badForm)).toThrow(ZodError);
  });

  it.each(["6", "-6,33"])("D3 (A4): monthlyRate %j outside the format throws FormInputError", (monthlyRate) => {
    const badForm: SimulationFormValues = {
      ...rfcForm,
      monthlyRate,
    };
    expect(() => toSimulateRequest(badForm)).toThrow(FormInputError);
    expect(() => toSimulateRequest(badForm)).toThrow("Taxa deve ser até 99,99%");
  });
});

describe("toSimulateRequest interest-only", () => {
  it("sends the fixed installment instead of the count", () => {
    const request = toSimulateRequest({
      amount: "100.000,00",
      monthlyRate: "6,00",
      installmentCount: "",
      type: "INTEREST_ONLY",
      fixedInstallment: "8.000,00",
      frequency: "MONTHLY",
      firstDueDate: "2027-01-15",
    });
    expect(request).toMatchObject({ type: "INTEREST_ONLY", fixedInstallmentCents: 800000 });
    expect("installmentCount" in request).toBe(false);
  });
});

describe("contract by installment amount (taxa OU parcela)", () => {
  const byInstallment: SimulationFormValues = {
    amount: "3.000,00",
    monthlyRate: "",
    pricing: "INSTALLMENT",
    installmentAmount: "1.000,00",
    installmentCount: "4",
    frequency: "MONTHLY",
    firstDueDate: "2026-12-10",
  };

  it("sends the installment amount in cents and no rate", () => {
    expect(toSimulateRequest(byInstallment)).toEqual({
      type: "INSTALLMENT",
      principalCents: 300000,
      installmentAmountCents: 100000,
      installmentCount: 4,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-10",
    });
  });

  it("an empty installment amount is refused", () => {
    expect(() => toSimulateRequest({ ...byInstallment, installmentAmount: "" })).toThrow(MoneyError);
    expect(() => toSimulateRequest({ ...byInstallment, installmentAmount: undefined })).toThrow(MoneyError);
  });

  it("pricing RATE keeps using the rate even with an amount typed", () => {
    const request = toSimulateRequest({ ...byInstallment, pricing: "RATE", monthlyRate: "10,00" });
    expect(request.monthlyInterestRateBps).toBe(1000);
    expect(request.installmentAmountCents).toBeUndefined();
  });

  it("typed without decimals is normalized", () => {
    expect(toSimulateRequest(normalizeSimulationValues({ ...byInstallment, installmentAmount: "1000" }))).toMatchObject(
      {
        installmentAmountCents: 100000,
      },
    );
  });

  it("impliedRateText shows 8,33 for 3.000,00 in 4 x 1.000,00, even before the due date is filled", () => {
    expect(impliedRateText({ ...byInstallment, firstDueDate: "" })).toBe("8,33");
  });

  it("impliedRateText is null by rate, incomplete or not covering the principal", () => {
    expect(impliedRateText({ ...byInstallment, pricing: "RATE" })).toBeNull();
    expect(impliedRateText({ ...byInstallment, installmentAmount: "" })).toBeNull();
    expect(impliedRateText({ ...byInstallment, installmentAmount: undefined })).toBeNull();
    expect(impliedRateText({ ...byInstallment, installmentAmount: "500,00" })).toBeNull();
    expect(impliedRateText({ ...byInstallment, installmentCount: "x" })).toBeNull();
  });
});

describe("interest-only ignores the installment-amount mode", () => {
  const openEnded: SimulationFormValues = {
    amount: "100.000,00",
    monthlyRate: "6,00",
    pricing: "INSTALLMENT",
    installmentAmount: "1.000,00",
    installmentCount: "",
    type: "INTEREST_ONLY",
    fixedInstallment: "8.000,00",
    frequency: "MONTHLY",
    firstDueDate: "2027-01-15",
  };

  it("sends the rate and the fixed installment, never the installment amount", () => {
    const request = toSimulateRequest(openEnded);
    expect(request).toMatchObject({ monthlyInterestRateBps: 600, fixedInstallmentCents: 800000 });
    expect(request.installmentAmountCents).toBeUndefined();
  });

  it("impliedRateText is null", () => {
    expect(impliedRateText(openEnded)).toBeNull();
  });
});
