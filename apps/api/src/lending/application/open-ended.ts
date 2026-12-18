import {
  bps,
  cents,
  dueOpenEndedInstallments,
  firstPeriodInterest,
  isoDate,
  type OpenEndedFacts,
  type OpenEndedTerms,
} from "@pilla/finance";
import { ProblemException } from "../../core/http/problem-exception";
import type { ConfirmedPrepayment } from "../../payments/public/confirmed-allocations";
import type { InstallmentRow, LoanRow } from "../infra/schema";

/** Contrato "Juros mensais com reforço" (RFC-006): o único tipo sem cronograma fechado. */
export function isOpenEnded(loan: Pick<LoanRow, "type">): boolean {
  return loan.type === "INTEREST_ONLY";
}

/** Condições do contrato para as contas de @pilla/finance; `disbursedAt` vale quando o rascunho ainda não tem data. */
export function openEndedTermsOf(
  loan: Pick<
    LoanRow,
    | "principalCents"
    | "monthlyInterestRateBps"
    | "fixedInstallmentCents"
    | "interestBase"
    | "frequencyUnit"
    | "frequencyInterval"
    | "firstDueDate"
    | "disbursedAt"
    | "roundingStepCents"
  >,
  disbursedAt: string | null = loan.disbursedAt,
): OpenEndedTerms {
  // INTEREST_ONLY sempre tem parcela fixa e base (CHECK loans_open_ended_check); o desembolso vem de quem chama.
  if (
    loan.fixedInstallmentCents === null ||
    (loan.interestBase !== "CURRENT_BALANCE" && loan.interestBase !== "BASE_DEBT")
  ) {
    throw new Error("loan is not an open-ended contract");
  }
  if (disbursedAt === null) throw new Error("open-ended loan without disbursement date");
  return {
    principal: cents(BigInt(loan.principalCents)),
    monthlyInterestRate: bps(BigInt(loan.monthlyInterestRateBps)),
    fixedInstallment: cents(BigInt(loan.fixedInstallmentCents)),
    interestBase: loan.interestBase,
    frequency: {
      unit: loan.frequencyUnit === "DAY" ? "DAY" : "MONTH",
      interval: loan.frequencyInterval,
    },
    firstDueDate: isoDate(loan.firstDueDate),
    disbursementDate: isoDate(disbursedAt),
    roundingStep: cents(BigInt(loan.roundingStepCents)),
  };
}

/**
 * Fatos gravados (RFC-006 §3.3): principal das parcelas, dos reforços e das parcelas gravadas depois do último
 * reforço. A ordem entre parcela e reforço vem de `created_at` x `confirmed_at` (ambos `clock_timestamp()`, §3.13).
 */
export function openEndedFactsOf(
  installments: readonly Pick<InstallmentRow, "principalCents" | "createdAt">[],
  prepayments: readonly Pick<ConfirmedPrepayment, "principalCents" | "confirmedAt">[],
): OpenEndedFacts {
  const lastPrepayment = prepayments.reduce<Date | null>(
    (latest, item) => (latest === null || item.confirmedAt > latest ? item.confirmedAt : latest),
    null,
  );
  const since = installments.filter((item) => lastPrepayment === null || item.createdAt > lastPrepayment);
  return {
    scheduledPrincipal: installments.map((item) => cents(BigInt(item.principalCents))),
    prepaidPrincipal: prepayments.map((item) => cents(BigInt(item.principalCents))),
    scheduledPrincipalSinceLastPrepayment: cents(since.reduce((sum, item) => sum + BigInt(item.principalCents), 0n)),
  };
}

/** Condições que decidem se a parcela fixa cobre os juros do 1º período (RN-C21). */
export type OpenEndedConditions = Pick<
  LoanRow,
  | "principalCents"
  | "monthlyInterestRateBps"
  | "frequencyUnit"
  | "frequencyInterval"
  | "firstDueDate"
  | "roundingStepCents"
> & { readonly fixedInstallmentCents: number; readonly interestBase: "CURRENT_BALANCE" | "BASE_DEBT" };

/**
 * Parcela fixa e base de juros de INTEREST_ONLY já resolvidas (pedido ou contrato de origem). O esquema e o CHECK
 * `loans_open_ended_check` garantem as duas; faltando alguma, é erro de campo e não um contrato pela metade.
 */
export function requireOpenEndedFields(
  fixedInstallmentCents: number | null | undefined,
  interestBase: string | null | undefined,
): { fixedInstallmentCents: number; interestBase: "CURRENT_BALANCE" | "BASE_DEBT" } {
  if (
    fixedInstallmentCents === null ||
    fixedInstallmentCents === undefined ||
    (interestBase !== "CURRENT_BALANCE" && interestBase !== "BASE_DEBT")
  ) {
    throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
      { field: "fixedInstallmentCents", message: "Informe a parcela fixa e a base dos juros." },
    ]);
  }
  return { fixedInstallmentCents, interestBase };
}

/** RN-C21: a parcela fixa não pode ser menor que os juros do 1º período (senão a dívida cresceria). */
export function assertFixedCoversInterest(conditions: OpenEndedConditions): void {
  const terms = openEndedTermsOf({ ...conditions, disbursedAt: conditions.firstDueDate });
  if (terms.fixedInstallment < firstPeriodInterest(terms)) {
    throw new ProblemException(
      "FIXED_INSTALLMENT_BELOW_INTEREST",
      "A parcela fixa não pode ser menor que os juros do primeiro período.",
    );
  }
}

/** Instante maior que qualquer reforço: parcela ainda não gravada vale "depois" de todos (RFC-006 §3.13). */
const AFTER_EVERYTHING = new Date(8.64e15);

/**
 * As parcelas gravadas mais as que já estariam devidas em `date` e ainda não foram gravadas (cotações e prévias
 * em data futura; a confirmação grava de verdade antes de alocar). As acrescentadas têm id `pending-<número>`.
 */
export function rowsWithPending(
  loan: LoanRow,
  rows: readonly InstallmentRow[],
  prepayments: readonly ConfirmedPrepayment[],
  date: string,
): InstallmentRow[] {
  if (!isOpenEnded(loan) || loan.disbursedAt === null) return [...rows];
  const pending = dueOpenEndedInstallments(
    openEndedTermsOf(loan),
    openEndedFactsOf(rows, prepayments),
    rows.length,
    isoDate(date),
  );
  return [
    ...rows,
    ...pending.map((item): InstallmentRow => ({
      id: `pending-${String(item.number)}`,
      loanId: loan.id,
      number: item.number,
      dueDate: item.dueDate,
      principalCents: Number(item.principal),
      interestCents: Number(item.interest),
      totalCents: Number(item.total),
      scheduledPrepaymentCents: null,
      createdAt: AFTER_EVERYTHING,
    })),
  ];
}
