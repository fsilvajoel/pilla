import { bps, cents, generateSchedule, isoDate } from "@pilla/finance";
import type {
  Bps,
  Cents,
  InterestBase,
  IsoDate,
  OpenEndedProjection,
  ScheduleInput,
  ScheduledInstallment,
} from "@pilla/finance";
import type { LoanDetailResponse, SimulateLoanRequest } from "@pilla/schemas";
import { scheduledPrepaymentDetailOf } from "./scheduled-prepayment-detail";
import { simulateOpenEnded, simulateScheduledPrepaymentTerms } from "./simulation";
import type { ScheduledPrepaymentSimulation } from "./simulation";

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
  | ({
      readonly kind: "SCHEDULED_PREPAYMENT";
      readonly fixedInstallment: Cents;
      readonly prepayment: Cents;
      readonly installmentCount: number;
      /** taxa de referência informada (só exibição) */
      readonly referenceRate: Bps | null;
    } & ScheduledPrepaymentSimulation)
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
 * Monta o `ScheduleInput` como `scheduleInputOf` do backend na ativação (RFC-008 §3.3): taxa gravada,
 * `installmentAmount` quando existir, passo do contrato e tipo real (SINGLE_PAYMENT força uma parcela).
 */
export function buildScheduleInput(loan: LoanDetailResponse, disbursementDate: IsoDate): ScheduleInput {
  const terms = {
    principal: cents(BigInt(loan.principalCents)),
    monthlyInterestRate: bps(BigInt(loan.monthlyInterestRateBps)),
    firstDueDate: isoDate(loan.firstDueDate),
    frequency: loan.frequency,
    disbursementDate,
    roundingStep: cents(BigInt(loan.roundingStepCents)),
    ...(loan.installmentAmountCents === null ? {} : { installmentAmount: cents(BigInt(loan.installmentAmountCents)) }),
  };
  if (loan.type === "SINGLE_PAYMENT") return { ...terms, type: "SINGLE_PAYMENT" };
  if (loan.installmentCount === null) throw new Error("installmentCount is required for a closed schedule");
  return { ...terms, type: "INSTALLMENT", count: loan.installmentCount };
}

/**
 * Prévia do contrato em rascunho (RFC-008 §3.1, PRD-003), no navegador e sem lançar: usa `generateSchedule`
 * com o mesmo input da ativação e `simulateOpenEnded` para juros mensais. Se o 1º vencimento não for posterior ao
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
    if (loan.type === "INSTALLMENT_SCHEDULED_PREPAYMENT") {
      // Mesma função do servidor (RFC-009 §3.6): nada é gravado e a taxa equivalente é calculada, não lida do contrato.
      const detail = scheduledPrepaymentDetailOf(loan);
      if (detail === null) throw new Error("scheduled prepayment terms are incomplete");
      return {
        kind: "SCHEDULED_PREPAYMENT",
        ...simulateScheduledPrepaymentTerms(detail.terms, disbursementDate),
        fixedInstallment: cents(BigInt(detail.terms.fixedInstallmentCents)),
        prepayment: cents(BigInt(detail.terms.scheduledPrepaymentCents)),
        installmentCount: detail.terms.installmentCount,
        referenceRate: detail.referenceRateBps === null ? null : bps(BigInt(detail.referenceRateBps)),
      };
    }
    const schedule = generateSchedule(buildScheduleInput(loan, disbursementDate));
    const interest = cents(schedule.reduce((acc, line) => acc + line.interest, 0n));
    const total = cents(schedule.reduce((acc, line) => acc + line.total, 0n));
    return {
      kind: "CLOSED",
      interest,
      total,
      installmentAmount: cents(total / BigInt(schedule.length)),
      monthlyRate: bps(BigInt(loan.monthlyInterestRateBps)),
      schedule,
    };
  } catch {
    // Erros do motor (DueDateError, ScheduleError etc.) não podem quebrar a tela.
    return { kind: "ERROR", message: "Não foi possível calcular a prévia com os dados deste contrato." };
  }
}
