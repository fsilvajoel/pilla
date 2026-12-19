import { describe, expect, it } from "vitest";
import { FormInputError } from "./simulation-form";
import { rolloverScheduledDefaults, toScheduledRenegotiationRequest } from "./rollover-scheduled";

const base = {
  firstDueDate: "2026-02-10",
  installmentCount: "12",
  fixedInstallment: "1.000,00",
  prepaymentAmount: "1.330,00",
  prepaymentEvery: "6",
  referenceRate: "",
};

describe("toScheduledRenegotiationRequest", () => {
  it("envia os mesmos campos da criação, em centavos inteiros", () => {
    expect(toScheduledRenegotiationRequest(base, 10_000_00)).toEqual({
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      firstDueDate: "2026-02-10",
      installmentCount: 12,
      fixedInstallmentCents: 100_000,
      scheduledPrepaymentCents: 133_000,
      prepaymentEveryPeriods: 6,
    });
  });

  it("inclui a taxa de referência quando preenchida", () => {
    expect(toScheduledRenegotiationRequest({ ...base, referenceRate: "6,33" }, 10_000_00)).toMatchObject({
      referenceRateBps: 633,
    });
  });

  it("mantém a lista de meses do contrato de origem quando não há 'a cada N'", () => {
    const request = toScheduledRenegotiationRequest(
      { ...base, prepaymentEvery: "", prepaymentPositions: [3, 9] },
      10_000_00,
    );
    expect(request).toMatchObject({ prepaymentPositions: [3, 9] });
    expect(request).not.toHaveProperty("prepaymentEveryPeriods");
  });

  it("recusa total que não passa do principal", () => {
    expect(() => toScheduledRenegotiationRequest(base, 99_999_00)).toThrow(FormInputError);
  });

  it("recusa parcela fixa em formato inválido", () => {
    expect(() => toScheduledRenegotiationRequest({ ...base, fixedInstallment: "abc" }, 1_000_00)).toThrow(
      FormInputError,
    );
  });
});

describe("rolloverScheduledDefaults", () => {
  it("vem vazio sem contrato de origem da modalidade", () => {
    expect(rolloverScheduledDefaults(null).fixedInstallment).toBe("");
  });
});
