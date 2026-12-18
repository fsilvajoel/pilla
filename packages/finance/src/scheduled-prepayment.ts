import type { Bps, Cents } from "./money";
import { bps, cents } from "./money";
import { ScheduleError } from "./schedule";
import { splitEvenly } from "./split";

export interface ScheduledPrepaymentInput {
  readonly principal: Cents;
  /** parcela fixa mensal (RN-CP01). */
  readonly fixedInstallmentCents: Cents;
  readonly installmentCount: number;
  /** valor do reforço somado à parcela nas posições programadas. */
  readonly scheduledPrepaymentCents: Cents;
  /** posições (1..n) já validadas e ordenadas. */
  readonly prepaymentPositions: readonly number[];
}

export interface ScheduledPrepaymentRow {
  /** 1..n */
  readonly number: number;
  readonly fixedCents: Cents;
  /** 0 ou o valor do reforço. */
  readonly prepaymentCents: Cents;
  /** fixedCents + prepaymentCents */
  readonly totalCents: Cents;
  readonly principalCents: Cents;
  /** totalCents − principalCents (RN-CP03). */
  readonly interestCents: Cents;
}

export interface ScheduledPrepaymentSchedule {
  readonly rows: readonly ScheduledPrepaymentRow[];
  readonly interestTotalCents: Cents;
  readonly equivalentRateBps: Bps;
}

/**
 * PRD-005 RN-CP03/RN-CP10: principal_k = splitEvenly(principal, n)[k]; juros_k = total_k − principal_k;
 * taxa equivalente = juros totais ÷ (principal × n), em bps, meio para cima, só com bigint.
 */
export function generateScheduleWithScheduledPrepayment(input: ScheduledPrepaymentInput): ScheduledPrepaymentSchedule {
  const { principal, fixedInstallmentCents, installmentCount, scheduledPrepaymentCents, prepaymentPositions } = input;
  if (installmentCount < 1 || installmentCount % 1 !== 0) throw new ScheduleError("invalid installment count");
  if (principal <= 0n) throw new ScheduleError("principal must be positive");
  if (fixedInstallmentCents <= 0n || scheduledPrepaymentCents < 0n) throw new ScheduleError("invalid amounts");
  for (const position of prepaymentPositions) {
    if (position < 1 || position > installmentCount || position % 1 !== 0) {
      throw new ScheduleError("prepayment position out of range");
    }
  }

  const positions = new Set(prepaymentPositions);
  const principals = splitEvenly(principal, installmentCount);
  let interestTotal = 0n;
  const rows = principals.map((principalCents, index): ScheduledPrepaymentRow => {
    const number = index + 1;
    const prepayment = positions.has(number) ? scheduledPrepaymentCents : cents(0n);
    const total = cents(fixedInstallmentCents + prepayment);
    const interest = total - principalCents;
    if (interest < 0n) throw new ScheduleError("installment does not cover the principal");
    interestTotal += interest;
    return {
      number,
      fixedCents: fixedInstallmentCents,
      prepaymentCents: prepayment,
      totalCents: total,
      principalCents,
      interestCents: cents(interest),
    };
  });

  const denominator = principal * BigInt(installmentCount);
  const rate = (interestTotal * 10000n * 2n + denominator) / (denominator * 2n);
  return { rows, interestTotalCents: cents(interestTotal), equivalentRateBps: bps(rate) };
}

/**
 * Converte "reforço a cada N períodos" na lista de posições [N, 2N, ...] até `installmentCount` (RFC-009 §3.1).
 * Lista vazia quando N passa do nº de parcelas; o chamador recusa.
 */
export function normalizePrepaymentPositions(everyPeriods: number, installmentCount: number): number[] {
  if (everyPeriods < 1 || everyPeriods % 1 !== 0) throw new ScheduleError("invalid prepayment periodicity");
  const positions: number[] = [];
  for (let position = everyPeriods; position <= installmentCount; position += everyPeriods) positions.push(position);
  return positions;
}
