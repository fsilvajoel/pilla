import { cents, formatReais, MoneyError, parseReais } from "@pilla/finance";
import { createLoanRequest, normalizeDecimalText } from "@pilla/schemas";
import type { CreateLoanRequest, DefaultTermsResponse } from "@pilla/schemas";
import { FormInputError, normalizeSimulationValues, toSimulateRequest } from "./simulation-form";
import type { FormLoanType, SimulationFormValues } from "./simulation-form";
import { ZodError } from "zod";

/** Campos do novo contrato como o ADMIN digita: os da simulação mais cliente, encargos e observações (RF-11, RF-41). */
export interface NewLoanFormValues extends SimulationFormValues {
  /** id de uma pessoa cadastrada, ou "" enquanto nada foi escolhido */
  readonly personId: string;
  /** multa em %, duas casas, ex.: "2,00" (= 200 bps) */
  readonly lateFee: string;
  /** mora ao mês em %, duas casas, ex.: "1,00" (= 100 bps) */
  readonly lateInterest: string;
  /** carência em dias, ex.: "0" */
  readonly gracePeriodDays: string;
  /** texto livre; "" = ausente */
  readonly internalNotes: string;
  /** base dos juros em juros mensais com reforço: A (saldo atual) ou B (dívida base) */
  readonly interestBase?: "CURRENT_BALANCE" | "BASE_DEBT" | undefined;
  readonly type: FormLoanType;
  readonly fixedInstallment: string;
}

function bpsText(bps: number): string {
  return formatReais(cents(BigInt(bps)));
}

/**
 * Valores iniciais do formulário (RF-41: os parâmetros vêm preenchidos com o padrão e podem ser ajustados).
 * `monthlyRate`, `lateFee` e `lateInterest` são os bps do padrão escritos com `formatReais` de `@pilla/finance`
 * (633 bps vira "6,33"), `gracePeriodDays` é o número em texto, `frequency` é "MONTHLY" e os outros campos
 * (`amount`, `installmentCount`, `firstDueDate`, `personId`, `internalNotes`) começam como "".
 */
export function newLoanFormDefaults(defaults: DefaultTermsResponse): NewLoanFormValues {
  return {
    amount: "",
    monthlyRate: bpsText(defaults.suggestedMonthlyRateBps),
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
    lateFee: bpsText(defaults.lateFeeBps),
    lateInterest: bpsText(defaults.lateInterestMonthlyBps),
    gracePeriodDays: String(defaults.gracePeriodDays),
    internalNotes: "",
  };
}

/**
 * Converte os campos no corpo de POST /loans (RF-11, decisões do Joel de 17/11). A parte da simulação vem de
 * `toSimulateRequest` de `./simulation-form`; `lateFee` e `lateInterest` passam por `parseReais` ("2,00" vira
 * 200), `gracePeriodDays` vira número, `internalNotes` vazio fica de fora, e o objeto inteiro passa por
 * `createLoanRequest.parse` de `@pilla/schemas`. Texto fora do formato lança MoneyError (de `parseReais`) ou
 * ZodError (do Zod), sem tratamento.
 */
export function toCreateLoanRequest(values: NewLoanFormValues): CreateLoanRequest {
  return createLoanRequest.parse({
    ...toSimulateRequest(normalizeSimulationValues(values)),
    ...(values.type === "INTEREST_ONLY" ? { interestBase: values.interestBase ?? "CURRENT_BALANCE" } : {}),
    personId: values.personId,
    lateFeeBps: Number(parseReais(normalizeDecimalText(values.lateFee))),
    lateInterestMonthlyBps: Number(parseReais(normalizeDecimalText(values.lateInterest))),
    gracePeriodDays: Number(values.gracePeriodDays.trim()),
    ...(values.internalNotes === "" ? {} : { internalNotes: values.internalNotes }),
  });
}

/** Texto do formulário para cada campo que a validação pode recusar. */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  personId: "o cliente",
  principalCents: "o valor emprestado",
  monthlyInterestRateBps: "a taxa ao mês",
  installmentAmountCents: "o valor da parcela",
  installmentCount: "o número de parcelas",
  fixedInstallmentCents: "a parcela fixa",
  scheduledPrepaymentCents: "o valor do reforço",
  prepaymentEveryPeriods: "a periodicidade do reforço",
  prepaymentPositions: "os meses de reforço",
  referenceRateBps: "a taxa de referência",
  interestBase: "a base dos juros",
  frequency: "a periodicidade",
  firstDueDate: "o 1º vencimento",
  lateFeeBps: "a multa",
  lateInterestMonthlyBps: "a mora",
  gracePeriodDays: "a carência",
  internalNotes: "as observações",
};

/**
 * Mensagem para o ADMIN quando `toCreateLoanRequest` lança (DEF-013): diz qual campo conferir em vez do aviso
 * genérico. Erro de formato de valor/taxa traz a regra do campo; erro desconhecido cai no aviso genérico.
 */
export function describeNewLoanError(error: unknown): string {
  if (error instanceof FormInputError) return error.message;
  if (error instanceof MoneyError) return "Valor ou taxa em formato inválido. Use números, como 5.000,00.";
  if (error instanceof ZodError) {
    const fields = [...new Set(error.issues.map((issue) => FIELD_LABELS[String(issue.path[0])]))].filter(
      (label): label is string => label !== undefined,
    );
    if (fields.length > 0) return `Confira ${fields.join(", ")}.`;
  }
  return "Confira os campos do contrato.";
}
