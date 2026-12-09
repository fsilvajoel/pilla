import {
  baseDebt,
  cents,
  nextOpenEndedInstallment,
  openAmount,
  openEndedBalance,
  openEndedDueDate,
  prepaymentQuote,
  prepaymentToFinishIn,
  projectOpenEnded,
  unscheduledPrincipal,
  type Cents,
  type IsoDate,
  type OpenEndedSummary,
} from "@pilla/finance";
import {
  ONLY_INTEREST_MONTHS,
  type DashboardOpenEnded,
  type LoanOpenEnded,
  type PortalPrepaymentQuoteResponse,
  type PrepaymentQuoteResponse,
  type PrepaymentSummary,
} from "@pilla/schemas";
import type { ConfirmedAllocation, ConfirmedPrepayment } from "../../payments/public/confirmed-allocations";
import type { InstallmentRow, LoanRow } from "../infra/schema";
import { lateTermsOf, openInstallments } from "./loan-assessment";
import { openEndedFactsOf, openEndedTermsOf, rowsWithPending } from "./open-ended";

/** Visão de um contrato INTEREST_ONLY ACTIVE em uma data; tudo é calculado das parcelas e dos reforços (ADR-0005). */
export type OpenEndedLoanState = {
  readonly loan: LoanRow;
  readonly rows: readonly InstallmentRow[];
  readonly allocations: readonly ConfirmedAllocation[];
  readonly prepayments: readonly ConfirmedPrepayment[];
};

function summaryView(summary: OpenEndedSummary): PrepaymentSummary {
  return {
    unscheduledPrincipalCents: Number(summary.unscheduledPrincipal),
    nextInterestCents: Number(summary.nextInterest),
    nextAmortizationCents: Number(summary.nextAmortization),
    remainingInstallments: summary.remainingInstallments,
    payoffDate: summary.payoffDate,
    futureInterestCents: summary.futureInterest === null ? null : Number(summary.futureInterest),
  };
}

/** Bloco `openEnded` do detalhe (RFC-006 §3.10). */
export function openEndedDetailOf(state: OpenEndedLoanState): LoanOpenEnded {
  const { loan, rows, allocations, prepayments } = state;
  const terms = openEndedTermsOf(loan);
  const facts = openEndedFactsOf(rows, prepayments);
  const nextNumber = rows.length + 1;
  const next = nextOpenEndedInstallment(terms, facts, nextNumber);
  const firstOpen = openInstallments(rows, allocations).find((item) => openAmount(item.open) > 0n);
  const projection = projectOpenEnded(terms, facts, nextNumber);
  const last = rows[rows.length - 1];
  const finite = !projection.endless && !projection.truncated;
  const payoffDate = finite ? (projection.payoffDate ?? last?.dueDate ?? null) : null;
  return {
    unscheduledPrincipalCents: Number(unscheduledPrincipal(terms, facts)),
    baseDebtCents: Number(baseDebt(terms, facts)),
    nextDueDate: firstOpen?.row.dueDate ?? next?.dueDate ?? null,
    nextInterestCents: firstOpen === undefined ? Number(next?.interest ?? 0n) : Number(firstOpen.open.openInterest),
    nextAmortizationCents:
      firstOpen === undefined ? Number(next?.principal ?? 0n) : Number(firstOpen.open.openPrincipal),
    projectedPayoffDate: payoffDate,
    interestReceivedCents: allocations.reduce((sum, item) => sum + item.interestCents, 0),
    prepayments: prepayments.map((prepayment, index) => {
      // Fatos logo antes deste reforço: parcelas já gravadas e reforços anteriores (§3.13, `confirmed_at`).
      const before = rows.filter((row) => row.createdAt < prepayment.confirmedAt);
      const earlier = prepayments.slice(0, index);
      const number = before.length + 1;
      const interestBefore = nextOpenEndedInstallment(terms, openEndedFactsOf(before, earlier), number);
      const factsAfter = openEndedFactsOf(before, [...earlier, prepayment]);
      const interestAfter = nextOpenEndedInstallment(terms, factsAfter, number);
      return {
        paymentId: prepayment.paymentId,
        paidAt: prepayment.paidAt,
        amountCents: prepayment.amountCents,
        principalCents: prepayment.principalCents,
        interestBeforeCents: Number(interestBefore?.interest ?? 0n),
        interestAfterCents: Number(interestAfter?.interest ?? 0n),
        effectiveFromDueDate: interestAfter === null ? null : openEndedDueDate(terms, number),
      };
    }),
  };
}

/** Parcelas, em aberto e fatos com as devidas em `date` ainda não gravadas (a confirmação grava antes de alocar). */
function withPending(state: OpenEndedLoanState, date: IsoDate) {
  const rows = rowsWithPending(state.loan, state.rows, state.prepayments, date);
  const terms = openEndedTermsOf(state.loan);
  return {
    terms,
    facts: openEndedFactsOf(rows, state.prepayments),
    opens: openInstallments(rows, state.allocations).map((item) => item.open),
    nextNumber: rows.length + 1,
  };
}

/** Valor que quita o contrato em `date` (RN-C26): parcelas em aberto, encargos e principal não parcelado. */
export function openEndedPayoffAt(state: OpenEndedLoanState, date: IsoDate): Cents {
  const { terms, facts, opens } = withPending(state, date);
  return openEndedBalance(opens, unscheduledPrincipal(terms, facts), lateTermsOf(state.loan), date);
}

/** Simulação do reforço (RFC-006 §3.9, RF-26), com atalhos. Falha com AllocationError se passar da quitação. */
export function prepaymentQuoteOf(
  state: OpenEndedLoanState,
  amountCents: number,
  date: IsoDate,
): PrepaymentQuoteResponse {
  const { terms, facts, opens, nextNumber } = withPending(state, date);
  const lateTerms = lateTermsOf(state.loan);
  const quote = prepaymentQuote({
    terms,
    facts: openEndedFactsOf(state.rows, state.prepayments),
    generatedCount: state.rows.length,
    installments: openInstallments(state.rows, state.allocations).map((item) => item.open),
    lateTerms,
    amount: cents(BigInt(amountCents)),
    date,
  });
  const unscheduled = unscheduledPrincipal(terms, facts);
  const step = terms.roundingStep;
  const payoff = openEndedBalance(opens, unscheduled, lateTerms, date);
  const toInstallments = quote.allocation.allocations.reduce(
    (sum, item) => sum + item.lateCharges + item.interest + item.principal,
    0n,
  );
  return {
    date,
    amountCents,
    toInstallmentsCents: Number(toInstallments),
    prepaymentPrincipalCents: Number(quote.allocation.prepaymentPrincipal),
    effectiveFromDueDate: quote.effectiveFromDueDate,
    before: summaryView(quote.before),
    after: summaryView(quote.after),
    shortcuts: {
      halfCents: Number((unscheduled / 2n / step) * step),
      payoffCents: Number(payoff),
      finishIn6Cents: Number(prepaymentToFinishIn(terms, facts, nextNumber, 6)),
      finishIn12Cents: Number(prepaymentToFinishIn(terms, facts, nextNumber, 12)),
    },
  };
}

/** DTO do portal: sem atalhos (RFC-006 §3.14). */
export function portalPrepaymentQuoteOf(
  state: OpenEndedLoanState,
  amountCents: number,
  date: IsoDate,
): PortalPrepaymentQuoteResponse {
  const quote = prepaymentQuoteOf(state, amountCents, date);
  return {
    amountCents: quote.amountCents,
    date: quote.date,
    toInstallmentsCents: quote.toInstallmentsCents,
    prepaymentPrincipalCents: quote.prepaymentPrincipalCents,
    effectiveFromDueDate: quote.effectiveFromDueDate,
    before: quote.before,
    after: quote.after,
  };
}

/** Meses inteiros entre duas datas (dia do mês conta: 31/01 -> 28/02 ainda não fecha um mês). */
function monthsBetween(from: string, to: string): number {
  const months =
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
  return Math.max(0, to.slice(8, 10) < from.slice(8, 10) ? months - 1 : months);
}

/** Bloco `openEnded` do painel da carteira (RFC-006 §3.10, RF-51): só contratos ACTIVE de juros mensais. */
export function dashboardOpenEndedOf(states: readonly OpenEndedLoanState[], today: string): DashboardOpenEnded {
  const month = today.slice(0, 7);
  let recurringInterestCents = 0;
  const thisMonth = { count: 0, amountCents: 0 };
  const idle: DashboardOpenEnded["interestOnlyWithoutPrepayment"] = [];
  for (const state of states) {
    recurringInterestCents += openEndedDetailOf(state).nextInterestCents;
    for (const prepayment of state.prepayments) {
      if (prepayment.paidAt.startsWith(month)) {
        thisMonth.count += 1;
        thisMonth.amountCents += prepayment.amountCents;
      }
    }
    const last = state.prepayments[state.prepayments.length - 1];
    // ACTIVE sempre tem desembolso (CHECK loans_disbursed_at_check).
    const since = last?.paidAt ?? String(state.loan.disbursedAt);
    const months = monthsBetween(since, today);
    if (months >= ONLY_INTEREST_MONTHS) {
      idle.push({
        loanId: state.loan.id,
        loanNumber: state.loan.loanNumber,
        personId: state.loan.personId,
        monthsSinceLastPrepayment: months,
      });
    }
  }
  return {
    loanCount: states.length,
    recurringInterestCents,
    prepaymentsThisMonth: thisMonth,
    interestOnlyWithoutPrepayment: idle,
  };
}
