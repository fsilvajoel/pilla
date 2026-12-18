// Modalidade INSTALLMENT_SCHEDULED_PREPAYMENT (PRD-005, RF-200/RF-201): parcela fixa + reforços programados.
import { z } from "zod";
import { bpsSchema, positiveCentsSchema } from "../../common";

/** Campos próprios da modalidade; todos opcionais no formato, a obrigatoriedade vem da validação cruzada. */
export const scheduledPrepaymentFields = {
  /** valor final somado à parcela dos meses de reforço (RN-CP06) */
  scheduledPrepaymentCents: positiveCentsSchema.optional(),
  /** reforço a cada N períodos (posições N, 2N, ...); exclusivo com `prepaymentPositions` */
  prepaymentEveryPeriods: z.int().positive().optional(),
  /** posições (1-based, como o cronograma) que levam reforço; exclusivo com `prepaymentEveryPeriods` */
  prepaymentPositions: z.array(z.int()).optional(),
  /** taxa de referência, só exibição (RN-CP10: o motor usa a taxa equivalente) */
  referenceRateBps: bpsSchema.optional(),
};

export type ScheduledPrepaymentInput = {
  readonly principalCents?: number | undefined;
  readonly installmentCount?: number | undefined;
  readonly fixedInstallmentCents?: number | undefined;
  readonly scheduledPrepaymentCents?: number | undefined;
  readonly prepaymentEveryPeriods?: number | undefined;
  readonly prepaymentPositions?: readonly number[] | undefined;
};

/** Nº de reforços do contrato: um por posição, ou ⌊n / N⌋ quando é "a cada N períodos". */
export function scheduledPrepaymentCount(r: ScheduledPrepaymentInput): number {
  if (r.prepaymentPositions !== undefined) return r.prepaymentPositions.length;
  if (r.prepaymentEveryPeriods !== undefined && r.installmentCount !== undefined) {
    return Math.floor(r.installmentCount / r.prepaymentEveryPeriods);
  }
  return 0;
}

/**
 * Validação cruzada do cadastro (RF-201, CA-CP-10). Devolve os problemas em pt-BR; lista vazia = válido.
 * Total do contrato (RN-CP01) = n × parcela fixa + nº de reforços × reforço, e precisa passar do principal.
 */
export function scheduledPrepaymentIssues(r: ScheduledPrepaymentInput): string[] {
  const issues: string[] = [];
  const n = r.installmentCount;
  if (n === undefined || !Number.isInteger(n) || n <= 0) issues.push("O número de parcelas deve ser maior que zero.");
  if (r.fixedInstallmentCents === undefined || r.fixedInstallmentCents <= 0) {
    issues.push("A parcela fixa deve ser maior que zero.");
  }
  if (r.scheduledPrepaymentCents === undefined || r.scheduledPrepaymentCents <= 0) {
    issues.push("O valor do reforço programado deve ser maior que zero.");
  }
  const hasEvery = r.prepaymentEveryPeriods !== undefined;
  const hasPositions = r.prepaymentPositions !== undefined;
  if (hasEvery === hasPositions) {
    issues.push("Informe a periodicidade do reforço ou a lista de posições, e não os dois.");
  }
  if (r.prepaymentEveryPeriods !== undefined && r.prepaymentEveryPeriods <= 0) {
    issues.push("A periodicidade do reforço deve ser maior que zero.");
  }
  if (r.prepaymentPositions !== undefined) {
    const positions = r.prepaymentPositions;
    if (positions.length === 0) issues.push("A lista de posições do reforço não pode ser vazia.");
    if (new Set(positions).size !== positions.length) issues.push("A lista de posições do reforço tem repetidas.");
    if (positions.some((p) => p < 1 || (n !== undefined && p > n))) {
      issues.push("Toda posição de reforço deve estar entre 1 e o número de parcelas.");
    }
  }
  if (
    issues.length === 0 &&
    n !== undefined &&
    r.fixedInstallmentCents !== undefined &&
    r.scheduledPrepaymentCents !== undefined &&
    r.principalCents !== undefined
  ) {
    const total = n * r.fixedInstallmentCents + scheduledPrepaymentCount(r) * r.scheduledPrepaymentCents;
    if (total <= r.principalCents) issues.push("O total do contrato deve ser maior que o principal.");
  }
  return issues;
}
