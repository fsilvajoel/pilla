import { cents, rateFromInstallment, ScheduleError } from "@pilla/finance";
import type { Frequency } from "@pilla/finance";
import { ProblemException } from "../../core/http/problem-exception";
import { equivalentRateOf, SCHEDULED_PREPAYMENT_TYPE, type ScheduledTerms } from "./scheduled-prepayment";

/**
 * Taxa e valor fixo da parcela como ficam gravados no contrato (nulo quando o contrato vale pela taxa).
 * `equivalentRateBps` só existe em INSTALLMENT_SCHEDULED_PREPAYMENT, onde vale o mesmo que a taxa mensal (RFC-009 P1).
 */
export type LoanPricing = {
  monthlyInterestRateBps: number;
  installmentAmountCents: number | null;
  equivalentRateBps?: number;
};

/** Preço do contrato com reforços programados: a taxa equivalente é calculada aqui e nunca vem do cliente. */
export function scheduledPricing(terms: ScheduledTerms): LoanPricing & { equivalentRateBps: number } {
  const equivalentRateBps = equivalentRateOf(terms);
  return { monthlyInterestRateBps: equivalentRateBps, installmentAmountCents: null, equivalentRateBps };
}

type Terms = { type: string; principalCents: number; installmentCount: number | null; frequency: Frequency };

const NOT_COVERING = "O valor das parcelas não cobre o valor emprestado.";

// SINGLE_PAYMENT tem uma parcela só, qualquer que seja o `installmentCount` guardado.
function countOf(terms: Terms): number {
  return terms.type === "SINGLE_PAYMENT" ? 1 : (terms.installmentCount ?? 1);
}

/** Taxa ao mês implícita (bps) em `installmentAmountCents` × n parcelas; erro de campo se não cobrir o principal. */
function impliedRate(terms: Terms, installmentAmountCents: number): number {
  try {
    return Number(
      rateFromInstallment(
        cents(BigInt(terms.principalCents)),
        cents(BigInt(installmentAmountCents)),
        countOf(terms),
        terms.frequency,
      ),
    );
  } catch (error) {
    if (!(error instanceof ScheduleError)) throw error;
    throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
      { field: "installmentAmountCents", message: NOT_COVERING },
    ]);
  }
}

/**
 * Contrato novo: pela parcela (total = parcela × n, juros = total − principal, taxa calculada e gravada) ou pela
 * taxa. O esquema Zod já exige exatamente um dos dois; sem nenhum, é erro no campo da parcela.
 */
export function creationPricing(
  request: Terms & {
    monthlyInterestRateBps?: number | undefined;
    installmentAmountCents?: number | undefined;
    scheduled?: ScheduledTerms | undefined;
  },
): LoanPricing {
  const { installmentAmountCents, monthlyInterestRateBps } = request;
  if (request.type === SCHEDULED_PREPAYMENT_TYPE && request.scheduled !== undefined) {
    return scheduledPricing(request.scheduled);
  }
  if (installmentAmountCents !== undefined) {
    return { monthlyInterestRateBps: impliedRate(request, installmentAmountCents), installmentAmountCents };
  }
  if (monthlyInterestRateBps === undefined) {
    throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
      { field: "installmentAmountCents", message: "Informe a taxa ou o valor da parcela." },
    ]);
  }
  return { monthlyInterestRateBps, installmentAmountCents: null };
}

type Current = Terms & { monthlyInterestRateBps: number; installmentAmountCents: number | null };
type Changes = {
  type?: string | undefined;
  principalCents?: number | undefined;
  installmentCount?: number | undefined;
  frequency?: Frequency | undefined;
  monthlyInterestRateBps?: number | undefined;
  installmentAmountCents?: number | undefined;
};

/**
 * INTEREST_ONLY (RFC-006) vale sempre pela taxa: a parcela dele é a fixa (`fixedInstallmentCents`), então o modo
 * "valor da parcela" não se aplica; ao virar INTEREST_ONLY o contrato solta a parcela e fica com a taxa vigente.
 */
function interestOnlyPricing(current: Current, changes: Changes): Partial<LoanPricing> {
  if (changes.installmentAmountCents !== undefined) {
    throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
      { field: "installmentAmountCents", message: "Juros mensais não têm valor de parcela; use a parcela fixa." },
    ]);
  }
  return {
    ...(changes.monthlyInterestRateBps === undefined ? {} : { monthlyInterestRateBps: changes.monthlyInterestRateBps }),
    ...(current.installmentAmountCents === null ? {} : { installmentAmountCents: null }),
  };
}

/**
 * Edição (rascunho ou contrato ativo): parcela nova recalcula a taxa; taxa nova solta a parcela (o contrato volta a
 * valer pela taxa); mudança de principal, nº de parcelas, periodicidade ou tipo num contrato pela parcela mantém a
 * parcela e recalcula a taxa. Sem nada disso, não mexe no preço.
 */
export function amendedPricing(current: Current, changes: Changes): Partial<LoanPricing> {
  const merged: Terms = {
    type: changes.type ?? current.type,
    principalCents: changes.principalCents ?? current.principalCents,
    installmentCount: changes.installmentCount ?? current.installmentCount,
    frequency: changes.frequency ?? current.frequency,
  };
  if (merged.type === "INTEREST_ONLY") return interestOnlyPricing(current, changes);
  if (changes.installmentAmountCents !== undefined) {
    return {
      monthlyInterestRateBps: impliedRate(merged, changes.installmentAmountCents),
      installmentAmountCents: changes.installmentAmountCents,
    };
  }
  if (changes.monthlyInterestRateBps !== undefined) {
    return { monthlyInterestRateBps: changes.monthlyInterestRateBps, installmentAmountCents: null };
  }
  const touched =
    changes.type !== undefined ||
    changes.principalCents !== undefined ||
    changes.installmentCount !== undefined ||
    changes.frequency !== undefined;
  if (current.installmentAmountCents === null || !touched) return {};
  return {
    monthlyInterestRateBps: impliedRate(merged, current.installmentAmountCents),
    installmentAmountCents: current.installmentAmountCents,
  };
}
