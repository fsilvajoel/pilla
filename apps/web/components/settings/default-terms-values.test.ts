import { describe, expect, it } from "vitest";
import { toFormValues, toUpdateRequest } from "./default-terms-values";

const response = {
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 3,
  suggestedMonthlyRateBps: 633,
  roundingStepCents: 500,
};

describe("default terms form values", () => {
  it("escreve bps e centavos com vírgula", () => {
    expect(toFormValues(response)).toEqual({
      lateFee: "2,00",
      lateInterest: "1,00",
      gracePeriodDays: "3",
      suggestedRate: "6,33",
      roundingStep: "5,00",
    });
  });

  it("volta ao corpo da API em inteiros", () => {
    expect(toUpdateRequest(toFormValues(response))).toEqual({ ok: true, data: response });
  });

  it("aponta o campo fora do formato", () => {
    const result = toUpdateRequest({ ...toFormValues(response), lateFee: "2", gracePeriodDays: "1,5" });
    expect(result).toEqual({
      ok: false,
      fieldErrors: { lateFee: "Use o formato 0,00", gracePeriodDays: "Use somente números inteiros" },
    });
  });

  it.each([100000, 123456789])("reabre e salva %i centavos com separador de milhar", (step) => {
    const terms = { ...response, roundingStepCents: step };
    expect(toUpdateRequest(toFormValues(terms))).toEqual({ ok: true, data: terms });
  });

  it.each(["1.00", "10,5", "1.0000,00", "1.00.000,00", ".100,00"])("recusa %s", (raw) => {
    const result = toUpdateRequest({ ...toFormValues(response), roundingStep: raw });
    expect(result).toEqual({ ok: false, fieldErrors: { roundingStep: "Use o formato 0,00" } });
  });
});
