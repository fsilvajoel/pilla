import { allocatePayment, AllocationError, byDueDate } from "./allocation";
import type { PaymentAllocation } from "./allocation";
import { lateChargesAt, openAmount, outstandingBalance } from "./balance";
import type { LateTerms, OpenInstallment } from "./balance";
import { addDays, addMonths, daysBetween } from "./date";
import type { IsoDate } from "./date";
import type { Frequency } from "./due-dates";
import { simpleInterest } from "./interest";
import type { Bps, Cents } from "./money";
import { cents } from "./money";
import { roundToStep } from "./rounding";
import { periodsFor } from "./schedule";
import type { ScheduledInstallment } from "./schedule";

/** RFC-006 §3.3: A = saldo atual, B = dívida base. */
export type InterestBase = "CURRENT_BALANCE" | "BASE_DEBT";
/** RFC-006 §3.5: pagamento comum ou reforço. */
export type PaymentKind = "REGULAR" | "PREPAYMENT";

export interface OpenEndedTerms {
  readonly principal: Cents;
  readonly monthlyInterestRate: Bps;
  readonly fixedInstallment: Cents;
  readonly interestBase: InterestBase;
  readonly frequency: Frequency;
  readonly firstDueDate: IsoDate;
  readonly disbursementDate: IsoDate;
  readonly roundingStep: Cents;
}

/** Fatos já gravados: principal das parcelas gravadas e principal dos reforços (alocações sem parcela). */
export interface OpenEndedFacts {
  readonly scheduledPrincipal: readonly Cents[];
  readonly prepaidPrincipal: readonly Cents[];
  /** principal das parcelas gravadas depois do último reforço (sem reforço: todas), para `baseDebt` (§3.3). */
  readonly scheduledPrincipalSinceLastPrepayment: Cents;
}

export class OpenEndedError extends Error {
  readonly code = "INVALID_OPEN_ENDED";
}

const sum = (values: readonly bigint[]): bigint => values.reduce((total, value) => total + value, 0n);
const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);
const DEFAULT_MAX_PERIODS = 360;

/** RFC-006 §3.3: principal que ainda não entrou em parcela nenhuma. */
export function unscheduledPrincipal(terms: OpenEndedTerms, facts: OpenEndedFacts): Cents {
  const value = terms.principal - sum(facts.scheduledPrincipal) - sum(facts.prepaidPrincipal);
  if (value < 0n) throw new OpenEndedError("scheduled and prepaid principal exceed the loan principal");
  return cents(value);
}

/** RFC-006 §3.3: principal em aberto logo depois do último reforço (sem reforço, o principal do contrato). */
export function baseDebt(terms: OpenEndedTerms, facts: OpenEndedFacts): Cents {
  return cents(unscheduledPrincipal(terms, facts) + facts.scheduledPrincipalSinceLastPrepayment);
}

function periodInterest(terms: OpenEndedTerms, base: Cents): Cents {
  return roundToStep(
    simpleInterest(base, terms.monthlyInterestRate, periodsFor(terms.frequency, 1)),
    terms.roundingStep,
  );
}

/** RN-C21: juros do 1º período; a parcela fixa não pode ser menor. */
export function firstPeriodInterest(terms: OpenEndedTerms): Cents {
  return periodInterest(terms, terms.principal);
}

/** Vencimento da parcela `number` (RFC-006 §3.2), sempre a partir da data original. */
export function openEndedDueDate(terms: OpenEndedTerms, number: number): IsoDate {
  const offset = (number - 1) * terms.frequency.interval;
  return terms.frequency.unit === "MONTH" ? addMonths(terms.firstDueDate, offset) : addDays(terms.firstDueDate, offset);
}

/** Início do período `number`: desembolso para a 1ª, vencimento da anterior para as demais (RFC-006 §3.2). */
export function periodStart(terms: OpenEndedTerms, number: number): IsoDate {
  return number === 1 ? terms.disbursementDate : openEndedDueDate(terms, number - 1);
}

/** RN-C23 / RFC-006 §3.4: a parcela `number` com os fatos atuais; null quando o não parcelado é zero. */
export function nextOpenEndedInstallment(
  terms: OpenEndedTerms,
  facts: OpenEndedFacts,
  number: number,
): ScheduledInstallment | null {
  const unscheduled = unscheduledPrincipal(terms, facts);
  if (unscheduled === 0n) return null;
  const base = terms.interestBase === "CURRENT_BALANCE" ? unscheduled : baseDebt(terms, facts);
  const interest = periodInterest(terms, base);
  const room = terms.fixedInstallment - interest;
  const principal = cents(room < 0n ? 0n : min(room, unscheduled));
  return {
    number,
    dueDate: openEndedDueDate(terms, number),
    principal,
    interest,
    total: cents(interest + principal),
  };
}

function withInstallment(facts: OpenEndedFacts, installment: ScheduledInstallment): OpenEndedFacts {
  return {
    scheduledPrincipal: [...facts.scheduledPrincipal, installment.principal],
    prepaidPrincipal: facts.prepaidPrincipal,
    scheduledPrincipalSinceLastPrepayment: cents(facts.scheduledPrincipalSinceLastPrepayment + installment.principal),
  };
}

function withPrepayment(facts: OpenEndedFacts, principal: Cents): OpenEndedFacts {
  if (principal === 0n) return facts;
  return {
    scheduledPrincipal: facts.scheduledPrincipal,
    prepaidPrincipal: [...facts.prepaidPrincipal, principal],
    scheduledPrincipalSinceLastPrepayment: cents(0n),
  };
}

/** Parcelas que `ensureOpenEndedInstallments` deve gravar em `today` (podem ser várias, se a rotina atrasou). */
export function dueOpenEndedInstallments(
  terms: OpenEndedTerms,
  facts: OpenEndedFacts,
  generatedCount: number,
  today: IsoDate,
): ScheduledInstallment[] {
  const due: ScheduledInstallment[] = [];
  let current = facts;
  for (let number = generatedCount + 1; daysBetween(periodStart(terms, number), today) >= 0; number += 1) {
    const installment = nextOpenEndedInstallment(terms, current, number);
    if (installment === null) break;
    due.push(installment);
    current = withInstallment(current, installment);
  }
  return due;
}

/** Projeção (simulador, previsão, cotação de reforço). Para em `maxPeriods` (padrão 360). */
export interface OpenEndedProjection {
  readonly installments: readonly ScheduledInstallment[];
  /** parcela fixa = juros: nunca termina sem reforço. */
  readonly endless: boolean;
  /** passou de maxPeriods. */
  readonly truncated: boolean;
  readonly payoffDate: IsoDate | null;
  readonly totalInterest: Cents | null;
}

export function projectOpenEnded(
  terms: OpenEndedTerms,
  facts: OpenEndedFacts,
  fromNumber: number,
  maxPeriods: number = DEFAULT_MAX_PERIODS,
): OpenEndedProjection {
  const installments: ScheduledInstallment[] = [];
  let current = facts;
  for (let number = fromNumber; ; number += 1) {
    const installment = nextOpenEndedInstallment(terms, current, number);
    if (installment === null) {
      const last = installments[installments.length - 1];
      return {
        installments,
        endless: false,
        truncated: false,
        payoffDate: last === undefined ? null : last.dueDate,
        totalInterest: cents(sum(installments.map((item) => item.interest))),
      };
    }
    if (installments.length >= maxPeriods) {
      return { installments, endless: false, truncated: true, payoffDate: null, totalInterest: null };
    }
    installments.push(installment);
    if (installment.principal === 0n) {
      return { installments, endless: true, truncated: false, payoffDate: null, totalInterest: null };
    }
    current = withInstallment(current, installment);
  }
}

/** RN-C25/RN-C26: saldo e quitação (iguais nessa modalidade): parcelas gravadas + encargos + não parcelado. */
export function openEndedBalance(
  installments: readonly OpenInstallment[],
  unscheduled: Cents,
  lateTerms: LateTerms,
  ref: IsoDate,
): Cents {
  return cents(outstandingBalance(installments, lateTerms, ref) + unscheduled);
}

/** RN-R13/RN-R14 (§3.5). */
export interface OpenEndedAllocation {
  /** por parcela */
  readonly allocations: readonly PaymentAllocation[];
  /** alocação sem parcela */
  readonly prepaymentPrincipal: Cents;
}

export interface OpenEndedPaymentInput {
  readonly amount: Cents;
  readonly kind: PaymentKind;
  readonly installments: readonly OpenInstallment[];
  readonly unscheduledPrincipal: Cents;
  readonly lateTerms: LateTerms;
  readonly paidAt: IsoDate;
}

function allocateUpTo(
  amount: bigint,
  installments: readonly OpenInstallment[],
  terms: LateTerms,
  ref: IsoDate,
): PaymentAllocation[] {
  const payable = min(amount, outstandingBalance(installments, terms, ref));
  return payable === 0n ? [] : allocatePayment(cents(payable), installments, terms, ref);
}

function allocated(allocations: readonly PaymentAllocation[]): bigint {
  return sum(allocations.map((a) => a.lateCharges + a.interest + a.principal));
}

/**
 * RFC-006 §3.5 / RN-R12 a RN-R14. Passos: (1) parcelas com vencimento <= paidAt, da mais antiga; em `REGULAR`, se
 * nenhuma estava em aberto, a parcela da vez; (2) o resto abate o principal não parcelado (alocação sem parcela);
 * (3) se ainda sobrar, as demais parcelas em aberto. Acima do saldo: PAYMENT_EXCEEDS_BALANCE.
 */
export function allocateOpenEndedPayment(input: OpenEndedPaymentInput): OpenEndedAllocation {
  const { amount, kind, installments, lateTerms, paidAt } = input;
  if (amount <= 0n) throw new AllocationError("INVALID_PAYMENT", "payment must be positive");
  if (amount > openEndedBalance(installments, input.unscheduledPrincipal, lateTerms, paidAt)) {
    throw new AllocationError("PAYMENT_EXCEEDS_BALANCE");
  }

  const owing = (i: OpenInstallment): boolean => openAmount(i) > 0n || lateChargesAt(i, lateTerms, paidAt) > 0n;
  const dueNow = installments.filter((i) => daysBetween(i.dueDate, paidAt) >= 0);
  let first = dueNow;
  if (kind === "REGULAR" && !dueNow.some(owing)) {
    const oldest = installments.filter(owing).sort(byDueDate)[0];
    first = oldest === undefined ? [] : [oldest];
  }
  const firstPart = allocateUpTo(amount, first, lateTerms, paidAt);
  let remaining = amount - allocated(firstPart);

  const prepayment = min(remaining, input.unscheduledPrincipal);
  remaining -= prepayment;

  const touched = new Set(first.map((i) => i.number));
  const rest = installments.filter((i) => !touched.has(i.number));
  const restPart = allocateUpTo(remaining, rest, lateTerms, paidAt);

  return { allocations: [...firstPart, ...restPart], prepaymentPrincipal: cents(prepayment) };
}

/** RF-26: antes e depois de um reforço de `amount` em `date`. */
export interface OpenEndedSummary {
  readonly unscheduledPrincipal: Cents;
  readonly nextInterest: Cents;
  readonly nextAmortization: Cents;
  /** parcelas ainda por gravar até quitar; null = sem fim. */
  readonly remainingInstallments: number | null;
  readonly payoffDate: IsoDate | null;
  readonly futureInterest: Cents | null;
}

export interface PrepaymentQuote {
  readonly allocation: OpenEndedAllocation;
  /** vencimento da 1ª parcela com o juro novo; null se o reforço não abate o não parcelado ou não resta nada. */
  readonly effectiveFromDueDate: IsoDate | null;
  readonly before: OpenEndedSummary;
  readonly after: OpenEndedSummary;
}

function summarize(terms: OpenEndedTerms, facts: OpenEndedFacts, fromNumber: number): OpenEndedSummary {
  const next = nextOpenEndedInstallment(terms, facts, fromNumber);
  const projection = projectOpenEnded(terms, facts, fromNumber);
  const finite = !projection.endless && !projection.truncated;
  return {
    unscheduledPrincipal: unscheduledPrincipal(terms, facts),
    nextInterest: next === null ? cents(0n) : next.interest,
    nextAmortization: next === null ? cents(0n) : next.principal,
    remainingInstallments: finite ? projection.installments.length : null,
    payoffDate: projection.payoffDate,
    futureInterest: projection.totalInterest,
  };
}

export interface PrepaymentQuoteInput {
  readonly terms: OpenEndedTerms;
  readonly facts: OpenEndedFacts;
  readonly generatedCount: number;
  readonly installments: readonly OpenInstallment[];
  readonly lateTerms: LateTerms;
  readonly amount: Cents;
  readonly date: IsoDate;
}

/**
 * RFC-006 §3.5, §3.2. Primeiro grava (em memória) as parcelas que já deveriam existir em `date`, como a confirmação
 * faz antes de alocar; depois aloca o reforço e compara a projeção antes e depois.
 */
export function prepaymentQuote(input: PrepaymentQuoteInput): PrepaymentQuote {
  const { terms, date } = input;
  const pending = dueOpenEndedInstallments(terms, input.facts, input.generatedCount, date);
  const facts = pending.reduce(withInstallment, input.facts);
  const installments = [
    ...input.installments,
    ...pending.map((p): OpenInstallment => ({
      number: p.number,
      dueDate: p.dueDate,
      openPrincipal: p.principal,
      openInterest: p.interest,
    })),
  ];
  const nextNumber = input.generatedCount + pending.length + 1;
  const allocation = allocateOpenEndedPayment({
    amount: input.amount,
    kind: "PREPAYMENT",
    installments,
    unscheduledPrincipal: unscheduledPrincipal(terms, facts),
    lateTerms: input.lateTerms,
    paidAt: date,
  });
  const afterFacts = withPrepayment(facts, allocation.prepaymentPrincipal);
  const after = summarize(terms, afterFacts, nextNumber);
  const affects = allocation.prepaymentPrincipal > 0n && after.unscheduledPrincipal > 0n;
  return {
    allocation,
    effectiveFromDueDate: affects ? openEndedDueDate(terms, nextNumber) : null,
    before: summarize(terms, facts, nextNumber),
    after,
  };
}

/**
 * Atalho "quitar em N parcelas": menor reforço, arredondado para cima ao passo, que termina em até `periods`
 * parcelas contadas a partir de `fromNumber`. Nunca passa do não parcelado.
 */
export function prepaymentToFinishIn(
  terms: OpenEndedTerms,
  facts: OpenEndedFacts,
  fromNumber: number,
  periods: number,
): Cents {
  const unscheduled = unscheduledPrincipal(terms, facts);
  const amountFor = (steps: bigint): bigint => min(steps * terms.roundingStep, unscheduled);
  const finishes = (steps: bigint): boolean => {
    const projection = projectOpenEnded(terms, withPrepayment(facts, cents(amountFor(steps))), fromNumber, periods);
    return !projection.endless && !projection.truncated;
  };
  let low = 0n;
  let high = (unscheduled + terms.roundingStep - 1n) / terms.roundingStep;
  while (low < high) {
    const middle = (low + high) / 2n;
    if (finishes(middle)) high = middle;
    else low = middle + 1n;
  }
  return cents(amountFor(low));
}
