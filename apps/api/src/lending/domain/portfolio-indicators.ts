import {
  addDays,
  daysBetween,
  loanStanding,
  openAmount,
  outstandingBalance,
  type IsoDate,
  type LateTerms,
  type OpenInstallment,
} from "@pilla/finance";

/** Janela de "terminam em breve" em dias (E17 D4); espelha ENDING_SOON_DAYS do schema da resposta. */
export const ENDING_SOON_WINDOW_DAYS = 30;

/** Um contrato ACTIVE com as parcelas em aberto (já com as alocações confirmadas) e as condições de atraso. */
export type PortfolioLoan = {
  readonly opens: readonly OpenInstallment[];
  readonly terms: LateTerms;
};

/** Valores em centavos e pontos-base ficam em bigint no domínio (ADR-0004); a borda converte para a resposta. */
export type StandingBucket = { count: number; outstandingCents: bigint };

export type PortfolioIndicators = {
  readonly standing: { current: StandingBucket; partial: StandingBucket; overdue: StandingBucket };
  readonly delinquencyBps: bigint;
  readonly averageDaysOverdue: number;
  readonly endingSoonCount: number;
};

function paidOf(open: OpenInstallment): bigint {
  return (open.payments ?? []).reduce(
    (sum, payment) => sum + payment.principal + payment.interest + payment.lateCharges,
    0n,
  );
}

/**
 * Indicadores da carteira em `today` (E17-F02, D4). Função pura sobre `loanStanding` e `outstandingBalance` de
 * `@pilla/finance`, sem regra nova. Atrasado = mesma regra de `/dashboard/today` (carência só isenta encargos, não o
 * atraso); parcial = em dia, mas com parcela paga em parte. Nada é gravado (ADR-0005).
 */
export function portfolioIndicators(loans: readonly PortfolioLoan[], today: IsoDate): PortfolioIndicators {
  const standing = {
    current: { count: 0, outstandingCents: 0n },
    partial: { count: 0, outstandingCents: 0n },
    overdue: { count: 0, outstandingCents: 0n },
  };
  let overdueBalance = 0n;
  let totalBalance = 0n;
  let overdueInstallments = 0;
  let overdueDays = 0;
  let endingSoonCount = 0;
  const windowEnd = addDays(today, ENDING_SOON_WINDOW_DAYS);
  for (const { opens, terms } of loans) {
    // Atrasada logo após o vencimento: a carência não entra aqui (decisão de 20/11, igual a assessLoan).
    const overdue = loanStanding(opens, { ...terms, graceDays: 0 }, today) === "OVERDUE";
    const partial = opens.some((open) => openAmount(open) > 0n && paidOf(open) > 0n);
    const bucket = overdue ? standing.overdue : partial ? standing.partial : standing.current;
    const balance = outstandingBalance(opens, terms, today);
    bucket.count += 1;
    bucket.outstandingCents += balance;
    totalBalance += balance;
    // Saldo em atraso (D4): só o saldo das parcelas vencidas, não o do contrato inteiro.
    const lateOpens = opens.filter((open) => openAmount(open) > 0n && daysBetween(open.dueDate, today) > 0);
    overdueBalance += outstandingBalance(lateOpens, terms, today);
    for (const open of lateOpens) {
      overdueInstallments += 1;
      overdueDays += daysBetween(open.dueDate, today);
    }
    const lastDue = opens.reduce<IsoDate | null>(
      (last, open) => (last === null || open.dueDate > last ? open.dueDate : last),
      null,
    );
    if (lastDue !== null && lastDue >= today && lastDue <= windowEnd) endingSoonCount += 1;
  }
  return {
    standing,
    // Carteira sem saldo: 0, sem dividir por zero (A2). Divisão de bigint já arredonda para baixo.
    delinquencyBps: totalBalance === 0n ? 0n : (overdueBalance * 10000n) / totalBalance,
    averageDaysOverdue:
      overdueInstallments === 0 ? 0 : (overdueDays - (overdueDays % overdueInstallments)) / overdueInstallments,
    endingSoonCount,
  };
}
