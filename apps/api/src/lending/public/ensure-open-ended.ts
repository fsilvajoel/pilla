import { dueOpenEndedInstallments, type IsoDate } from "@pilla/finance";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { newId } from "../../core/public/ids";
import { confirmedPrepaymentsByLoan } from "../../payments/public/confirmed-allocations";
import { openEndedFactsOf, openEndedTermsOf } from "../application/open-ended";
import { loanStoreOf } from "../infra/loan-repository";

/**
 * Grava as parcelas de "Juros mensais com reforço" que já entraram em `today` (RFC-006 §3.4), de forma idempotente:
 * trava o contrato, lê as parcelas e os reforços e escreve só as que faltam, com `created_at = clock_timestamp()`.
 * Devolve quantas gravou. Contrato que não é ACTIVE ou não é INTEREST_ONLY fica como está.
 */
export async function ensureOpenEndedInstallments(
  tx: PgDatabase<PgQueryResultHKT>,
  loanId: string,
  today: IsoDate,
): Promise<number> {
  const store = loanStoreOf(tx);
  const loan = await store.findForUpdate(loanId);
  if (loan === null || loan.status !== "ACTIVE" || loan.type !== "INTEREST_ONLY") return 0;
  const installments = await store.installmentsOf(loanId);
  const prepayments = await confirmedPrepaymentsByLoan(tx, loanId);
  const due = dueOpenEndedInstallments(
    openEndedTermsOf(loan),
    openEndedFactsOf(installments, prepayments),
    installments.length,
    today,
  );
  if (due.length === 0) return 0;
  await store.insertInstallments(
    due.map((item) => ({
      id: newId(),
      loanId,
      number: item.number,
      dueDate: item.dueDate,
      principalCents: Number(item.principal),
      interestCents: Number(item.interest),
      totalCents: Number(item.total),
    })),
  );
  return due.length;
}
