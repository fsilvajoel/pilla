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

describe("toSimulateRequest: parcelado com reforços programados (RFC-009 §3.6)", () => {
  const joel: SimulationFormValues = {
    type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
    amount: "10.000,00",
    monthlyRate: "",
    installmentCount: "6",
    fixedInstallment: "2.000,00",
    prepaymentAmount: "1.330,00",
    prepaymentMode: "EVERY",
    prepaymentEvery: "2",
    prepaymentPositions: "",
    referenceRate: "",
    frequency: "MONTHLY",
    firstDueDate: "2026-12-20",
  };

  it("a cada N meses vai como prepaymentEveryPeriods, sem taxa nem valor de parcela", () => {
    expect(toSimulateRequest(normalizeSimulationValues(joel))).toEqual({
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      principalCents: 1000000,
      installmentCount: 6,
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentEveryPeriods: 2,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
    });
  });

  it("meses específicos vão como prepaymentPositions ordenado; taxa de referência é opcional", () => {
    const request = toSimulateRequest(
      normalizeSimulationValues({
        ...joel,
        prepaymentMode: "POSITIONS",
        prepaymentPositions: "6, 2,4",
        referenceRate: "7",
      }),
    );
    expect(request.prepaymentPositions).toEqual([2, 4, 6]);
    expect(request.prepaymentEveryPeriods).toBeUndefined();
    expect(request.referenceRateBps).toBe(700);
  });

  it("recusa em pt-BR: posição fora do prazo, repetida, total que não passa do principal", () => {
    const run = (values: Partial<SimulationFormValues>): Error | null => {
      try {
        toSimulateRequest(normalizeSimulationValues({ ...joel, ...values }));
        return null;
      } catch (error) {
        return error instanceof Error ? error : null;
      }
    };
    expect(run({ prepaymentMode: "POSITIONS", prepaymentPositions: "7" })).toBeInstanceOf(FormInputError);
    expect(run({ prepaymentMode: "POSITIONS", prepaymentPositions: "2, 2" })?.message).toMatch(/repetidos/);
    expect(run({ amount: "50.000,00" })?.message).toBe("O total do contrato deve ser maior que o principal.");
    expect(run({ prepaymentAmount: "0,00" })?.message).toBe("O valor do reforço programado deve ser maior que zero.");
  });
});
