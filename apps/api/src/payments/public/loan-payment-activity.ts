import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { readPaymentActivity } from "../infra/payment-activity-reader";

/** Pagamentos e cobranças Pix de um contrato. */
export type LoanPaymentActivity = { readonly paymentCount: number; readonly pixChargeCount: number };

/**
 * Se o contrato já tem pagamento (PENDING_REVIEW, CONFIRMED, REJECTED ou REVERSED) ou cobrança Pix do portal
 * (ADR-0021). `db` pode ser a transação de quem chama, com o contrato já travado.
 */
export function loanPaymentActivity(db: PgDatabase<PgQueryResultHKT>, loanId: string): Promise<LoanPaymentActivity> {
  return readPaymentActivity(db, loanId);
}
