import { MoneyError, cents, formatReais, parseReais } from "@pilla/finance";
import { scheduledPrepaymentIssues } from "@pilla/schemas";
import type { ScheduledPrepaymentDetail } from "./scheduled-prepayment-detail";
import { FormInputError } from "./simulation-form";

/** Campos digitados em "Parcelado com reforços programados" ao renegociar (mesmos da criação, RFC-009 §3.8). */
export interface RolloverScheduledValues {
  readonly firstDueDate: string;
  readonly installmentCount: string;
  readonly fixedInstallment: string;
  readonly prepaymentAmount: string;
  /** "A cada N meses"; vazio quando o contrato de origem usa lista de meses */
  readonly prepaymentEvery: string;
  /** meses de reforço do contrato de origem, mantidos quando não há "a cada N" */
  readonly prepaymentPositions?: readonly number[] | undefined;
  /** taxa de referência em % (ex.: "6,33"), opcional */
  readonly referenceRate: string;
}

const DIGITS = /^\d+$/;
const RATE = /^\d{1,2},\d{2}$/;

function wholeNumber(text: string, message: string): number {
  const trimmed = text.trim();
  if (!DIGITS.test(trimmed)) throw new FormInputError(message);
  return Number(trimmed);
}

function reaisToCents(text: string, message: string): number {
  try {
    return Number(parseReais(text.trim()));
  } catch (error) {
    if (error instanceof MoneyError) throw new FormInputError(message);
    throw error;
  }
}

/**
 * Corpo de POST /loans/{id}/renegotiate para a modalidade de reforços programados, com os mesmos nomes da criação.
 * `newPrincipalCents` é o principal que a API vai usar (saldo capitalizado); serve só para conferir que o total
 * do contrato passa dele. Valor inválido lança `FormInputError` com texto em pt-BR.
 */
export function toScheduledRenegotiationRequest(
  values: RolloverScheduledValues,
  newPrincipalCents: number,
): Readonly<Record<string, unknown>> {
  const installmentCount = wholeNumber(values.installmentCount, "Informe o nº de parcelas com números inteiros.");
  const every = values.prepaymentEvery.trim();
  const everyPeriods = every === "" ? undefined : wholeNumber(every, "Informe a periodicidade do reforço em meses.");
  const terms = {
    installmentCount,
    fixedInstallmentCents: reaisToCents(values.fixedInstallment, "Informe a parcela fixa em reais."),
    scheduledPrepaymentCents: reaisToCents(values.prepaymentAmount, "Informe o valor do reforço em reais."),
    ...(everyPeriods === undefined
      ? values.prepaymentPositions === undefined
        ? {}
        : { prepaymentPositions: [...values.prepaymentPositions] }
      : { prepaymentEveryPeriods: everyPeriods }),
  };
  const [firstIssue] = scheduledPrepaymentIssues({ principalCents: newPrincipalCents, ...terms });
  if (firstIssue !== undefined) throw new FormInputError(firstIssue);
  const reference = values.referenceRate.trim();
  if (reference !== "" && !RATE.test(reference)) throw new FormInputError("Taxa de referência deve ser até 99,99%");
  return {
    type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
    firstDueDate: values.firstDueDate,
    ...terms,
    ...(reference === "" ? {} : { referenceRateBps: Number(parseReais(reference)) }),
  };
}

const reais = (value: number): string => formatReais(cents(BigInt(value)));

/** Valores iniciais da renegociação a partir do contrato de origem da mesma modalidade (campos vazios nos outros). */
export function rolloverScheduledDefaults(
  detail: ScheduledPrepaymentDetail | null,
): Pick<
  RolloverScheduledValues,
  "fixedInstallment" | "prepaymentAmount" | "prepaymentEvery" | "prepaymentPositions" | "referenceRate"
> {
  if (detail === null) {
    return { fixedInstallment: "", prepaymentAmount: "", prepaymentEvery: "", referenceRate: "" };
  }
  return {
    fixedInstallment: reais(detail.terms.fixedInstallmentCents),
    prepaymentAmount: reais(detail.terms.scheduledPrepaymentCents),
    prepaymentEvery:
      detail.terms.prepaymentEveryPeriods === undefined ? "" : String(detail.terms.prepaymentEveryPeriods),
    prepaymentPositions: detail.terms.prepaymentPositions,
    referenceRate: detail.referenceRateBps === null ? "" : reais(detail.referenceRateBps),
  };
}
