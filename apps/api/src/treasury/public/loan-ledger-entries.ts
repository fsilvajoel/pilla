import { and, asc, eq, inArray, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { ledgerEntries } from "../infra/schema";

/** Lançamento do Caixa ligado a um contrato ou a um pagamento dele. */
export type LoanLedgerEntry = {
  readonly accountId: string;
  readonly type: string;
  readonly component: string | null;
  readonly amountCents: number;
  readonly entryDate: string;
};

/**
 * Lançamentos do livro-caixa do contrato (origem LOAN) e dos pagamentos informados (origem PAYMENT), na ordem da data.
 * Serve à tela de confirmação do cancelamento (ADR-0025); só leitura.
 */
export async function ledgerEntriesOfLoan(
  db: PgDatabase<PgQueryResultHKT>,
  loanId: string,
  paymentIds: readonly string[],
): Promise<LoanLedgerEntry[]> {
  const ofLoan = and(eq(ledgerEntries.sourceType, "LOAN"), eq(ledgerEntries.sourceId, loanId));
  const ofPayments =
    paymentIds.length === 0
      ? undefined
      : and(eq(ledgerEntries.sourceType, "PAYMENT"), inArray(ledgerEntries.sourceId, [...paymentIds]));
  return db
    .select({
      accountId: ledgerEntries.accountId,
      type: ledgerEntries.type,
      component: ledgerEntries.component,
      amountCents: ledgerEntries.amountCents,
      entryDate: ledgerEntries.entryDate,
    })
    .from(ledgerEntries)
    .where(or(ofLoan, ofPayments))
    .orderBy(asc(ledgerEntries.entryDate), asc(ledgerEntries.id));
}
