import { parseReais } from "@pilla/finance";
import { normalizeDecimalText, simulateLoanRequest } from "@pilla/schemas";
import type { SimulateLoanRequest } from "@pilla/schemas";
import { frequencyOf } from "./simulation";
import type { FrequencyPreset } from "./simulation";

/** Campos da tela de simulação como o ADMIN digita (esboço do PRD-001 RF-10). */
export interface SimulationFormValues {
  /** valor emprestado em reais, ex.: "5.000,00" */
  readonly amount: string;
  /** taxa ao mês em %, duas casas, ex.: "6,33" (= 633 bps) */
  readonly monthlyRate: string;
  /** nº de parcelas, ex.: "6" */
  readonly installmentCount: string;
  readonly frequency: FrequencyPreset;
  /** 1º vencimento "AAAA-MM-DD" (valor de um input type="date") */
  readonly firstDueDate: string;
  /** modalidade; sem ela, parcelado */
  readonly type?: "INSTALLMENT" | "INTEREST_ONLY";
  /** parcela fixa em reais, ex.: "600,00" (só em juros mensais com reforço) */
  readonly fixedInstallment?: string;
}

/** Texto da tela fora do formato aceito (D1, D2); `message` é o texto mostrado ao usuário. */
export class FormInputError extends Error {
  readonly code = "INVALID_FORM_INPUT";
}

const INTEGER_DIGITS = /^\d+$/;

function parseInstallmentCount(text: string): number {
  if (!INTEGER_DIGITS.test(text)) throw new FormInputError("Use somente números inteiros");
  return Number(text);
}

const RATE = /^\d{1,2},\d{2}$/;

/** "6,33" → 633 bps; duas casas, sem milhar, de 0,00 a 99,99 (D2). */
function parseMonthlyRateBps(text: string): number {
  if (!RATE.test(text)) throw new FormInputError("Taxa deve ser até 99,99%");
  return Number(parseReais(text));
}

/**
 * Converte os campos da tela no corpo `SimulateLoanRequest` (RFC-004 §5, ADR-0013: Zod de `@pilla/schemas`),
 * com type INSTALLMENT. Valor e taxa passam por `parseReais` de `@pilla/finance` ("6,33" vira 633), a
 * periodicidade por `frequencyOf` de `./simulation`, e o resultado por `simulateLoanRequest.parse`. Texto fora
 * do formato lança o erro de `parseReais` (MoneyError) ou do Zod (ZodError).
 */
export function toSimulateRequest(values: SimulationFormValues): SimulateLoanRequest {
  const openEnded = values.type === "INTEREST_ONLY";
  return simulateLoanRequest.parse({
    type: openEnded ? "INTEREST_ONLY" : "INSTALLMENT",
    principalCents: Number(parseReais(values.amount)),
    // taxa em % com duas casas: "6,33" vira 633 bps
    monthlyInterestRateBps: parseMonthlyRateBps(values.monthlyRate),
    // RFC-006 §3.1: juros mensais têm parcela fixa e não têm nº de parcelas
    ...(openEnded
      ? { fixedInstallmentCents: Number(parseReais(values.fixedInstallment ?? "")) }
      : { installmentCount: parseInstallmentCount(values.installmentCount) }),
    frequency: frequencyOf(values.frequency),
    firstDueDate: values.firstDueDate,
  });
}

/**
 * Põe os campos digitados de forma natural no formato que `toSimulateRequest` exige (DEF-013, DEF-021): valor e
 * taxa passam por `normalizeDecimalText` ("1000" vira "1000,00", "6" vira "6,00") e o nº de parcelas perde os
 * espaços das pontas. Usado pela simulação, pelo novo contrato e pela edição do rascunho, para as três telas
 * aceitarem o mesmo texto.
 */
export function normalizeSimulationValues<T extends SimulationFormValues>(values: T): T {
  return {
    ...values,
    amount: normalizeDecimalText(values.amount),
    monthlyRate: normalizeDecimalText(values.monthlyRate),
    installmentCount: values.installmentCount.trim(),
    ...(values.fixedInstallment === undefined
      ? {}
      : { fixedInstallment: normalizeDecimalText(values.fixedInstallment) }),
  };
}
