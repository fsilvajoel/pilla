import { cents, dueOpenEndedInstallments, isoDate, unscheduledPrincipal, type Cents } from "@pilla/finance";
import { openEndedFactsOf } from "../../lending/public/open-ended-facts";
import type { PaymentLoan, PaymentLoanInstallment } from "../../lending/public/loan-for-payment";
import type { ConfirmedPrepayment } from "../public/confirmed-allocations";

/** Parcelas do contrato e principal ainda não parcelado, como a prévia e a confirmação os enxergam. */
export type OpenEndedPicture = {
  readonly installments: readonly PaymentLoanInstallment[];
  readonly unscheduled: Cents;
};

/** Instante maior que qualquer reforço: parcela ainda não gravada vale "depois" de todos (RFC-006 §3.13). */
const AFTER_EVERYTHING = new Date(8.64e15);

/**
 * RFC-006 §3.3 e §3.4: o contrato "Juros mensais com reforço" com as parcelas que já deveriam existir em `today` e
 * ainda não foram gravadas (a confirmação as grava antes de alocar; a prévia só as enxerga, com id `pending-<n>`),
 * mais o principal não parcelado. Fora desse tipo: as parcelas gravadas e zero.
 */
export function openEndedPictureOf(
  loan: PaymentLoan,
  prepayments: readonly ConfirmedPrepayment[],
  today: string,
): OpenEndedPicture {
  if (loan.openEnded === null) return { installments: loan.installments, unscheduled: cents(0n) };
  const pending =
    loan.status === "ACTIVE"
      ? dueOpenEndedInstallments(
          loan.openEnded,
          openEndedFactsOf(loan.installments, prepayments),
          loan.installments.length,
          isoDate(today),
        )
      : [];
  const installments: PaymentLoanInstallment[] = [
    ...loan.installments,
    ...pending.map((item) => ({
      id: `pending-${String(item.number)}`,
      number: item.number,
      dueDate: item.dueDate,
      principalCents: Number(item.principal),
      interestCents: Number(item.interest),
      createdAt: AFTER_EVERYTHING,
    })),
  ];
  return {
    installments,
    unscheduled: unscheduledPrincipal(loan.openEnded, openEndedFactsOf(installments, prepayments)),
  };
}
