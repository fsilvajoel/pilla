import { bps, cents } from "@pilla/finance";
import type { Bps, Cents, InterestBase, IsoDate, OpenEndedProjection, ScheduledInstallment } from "@pilla/finance";
import type { LoanDetailResponse, SimulateLoanRequest } from "@pilla/schemas";
import { simulate, simulateOpenEnded } from "./simulation";

/** Resultado da prévia do contrato em rascunho (RFC-008 §3.1): cronograma fechado, sem prazo ou erro. */
export type PreviewResult =
  | {
      readonly kind: "CLOSED";
      readonly interest: Cents;
      readonly total: Cents;
      readonly installmentAmount: Cents;
      readonly monthlyRate: Bps;
      readonly schedule: readonly ScheduledInstallment[];
    }
  | {
      readonly kind: "OPEN_ENDED";
      readonly fixedInstallment: Cents;
      readonly monthlyRate: Bps;
      readonly firstPeriodInterest: Cents;
      readonly projections: Readonly<Record<InterestBase, OpenEndedProjection>>;
    }
  | { readonly kind: "ERROR"; readonly message: string };

/**
 * Monta o pedido de simulação a partir do contrato em rascunho (mapeamento direto, termos congelados, ADR-0008).
 * Em SINGLE_PAYMENT força `installmentCount` = 1, como o backend faz.
 */
export function buildPreviewInput(loan: LoanDetailResponse): SimulateLoanRequest {
  return {
    type: loan.type,
    principalCents: loan.principalCents,
    monthlyInterestRateBps: loan.monthlyInterestRateBps,
    installmentAmountCents: loan.installmentAmountCents ?? undefined,
    installmentCount: loan.type === "SINGLE_PAYMENT" ? 1 : (loan.installmentCount ?? undefined),
    fixedInstallmentCents: loan.fixedInstallmentCents ?? undefined,
    frequency: loan.frequency,
    firstDueDate: loan.firstDueDate,
  };
}

/**
 * Prévia do contrato em rascunho (RFC-008 §3.1, PRD-003), no navegador e sem lançar: reusa `simulate` e
 * `simulateOpenEnded` com o passo de arredondamento do contrato. Se o 1º vencimento não for posterior ao
 * desembolso (RN-C04), ou se o motor falhar, devolve `ERROR` com mensagem em pt-BR.
 */
export function preview(loan: LoanDetailResponse, disbursementDate: IsoDate): PreviewResult {
  if (loan.firstDueDate <= disbursementDate) {
    return { kind: "ERROR", message: "O 1º vencimento deve ser posterior à data do desembolso." };
  }
  const request = buildPreviewInput(loan);
  const roundingStep = cents(BigInt(loan.roundingStepCents));
  try {
    if (loan.type === "INTEREST_ONLY") {
      const result = simulateOpenEnded(request, disbursementDate, roundingStep);
      return {
        kind: "OPEN_ENDED",
        fixedInstallment: cents(BigInt(loan.fixedInstallmentCents ?? 0)),
        monthlyRate: bps(BigInt(loan.monthlyInterestRateBps)),
        firstPeriodInterest: result.firstPeriodInterest,
        projections: result.projections,
      };
    }
    const result = simulate(request, disbursementDate, roundingStep);
    return { kind: "CLOSED", ...result };
  } catch {
    // Erros do motor (DueDateError, ScheduleError etc.) não podem quebrar a tela.
    return { kind: "ERROR", message: "Não foi possível calcular a prévia com os dados deste contrato." };
  }
}
