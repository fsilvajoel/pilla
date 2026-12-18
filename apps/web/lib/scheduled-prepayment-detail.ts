import type { LoanDetailResponse } from "@pilla/schemas";
import type { ScheduledPrepaymentTerms } from "./simulation";

/**
 * Campos do reforço programado do detalhe do contrato (RFC-009 §3.4). O detalhe os traz nulos nos outros tipos;
 * aqui eles são lidos como valores desconhecidos e validados, para a tela não depender de campo ausente.
 */
export interface ScheduledPrepaymentDetail {
  readonly terms: ScheduledPrepaymentTerms;
  /** taxa de referência informada, só exibição */
  readonly referenceRateBps: number | null;
  /** taxa equivalente gravada pelo servidor (RN-CP10) */
  readonly equivalentRateBps: number | null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function positionsOrNull(value: unknown): readonly number[] | null {
  if (!Array.isArray(value)) return null;
  const items: readonly unknown[] = value;
  const numbers = items.filter((item): item is number => typeof item === "number" && Number.isInteger(item));
  return numbers.length === items.length && numbers.length > 0 ? numbers : null;
}

/** Termos do reforço programado do contrato, ou `null` se não for dessa modalidade ou faltar algum campo. */
export function scheduledPrepaymentDetailOf(loan: LoanDetailResponse): ScheduledPrepaymentDetail | null {
  if (loan.type !== "INSTALLMENT_SCHEDULED_PREPAYMENT") return null;
  const extra: Readonly<Record<string, unknown>> = loan;
  const prepayment = numberOrNull(extra["scheduledPrepaymentCents"]);
  const every = numberOrNull(extra["prepaymentEveryPeriods"]);
  const positions = positionsOrNull(extra["prepaymentPositions"]);
  if (loan.installmentCount === null || loan.fixedInstallmentCents === null || prepayment === null) return null;
  if ((every === null) === (positions === null)) return null;
  return {
    terms: {
      principalCents: loan.principalCents,
      installmentCount: loan.installmentCount,
      fixedInstallmentCents: loan.fixedInstallmentCents,
      scheduledPrepaymentCents: prepayment,
      prepaymentEveryPeriods: every ?? undefined,
      prepaymentPositions: positions ?? undefined,
      frequency: loan.frequency,
      firstDueDate: loan.firstDueDate,
    },
    referenceRateBps: numberOrNull(extra["referenceRateBps"]),
    equivalentRateBps: numberOrNull(extra["equivalentRateBps"]),
  };
}
