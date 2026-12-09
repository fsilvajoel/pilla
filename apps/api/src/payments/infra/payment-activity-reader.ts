import { count, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { payments, pixCharges } from "./schema";

/** Quantos pagamentos (qualquer status) e cobranças Pix o contrato tem (índices por loan_id). */
export async function readPaymentActivity(
  db: PgDatabase<PgQueryResultHKT>,
  loanId: string,
): Promise<{ paymentCount: number; pixChargeCount: number }> {
  const paid = await db.select({ n: count() }).from(payments).where(eq(payments.loanId, loanId));
  const charged = await db.select({ n: count() }).from(pixCharges).where(eq(pixCharges.loanId, loanId));
  // count() devolve sempre uma linha; a soma evita ramo morto (LI-018).
  const total = (rows: { n: number }[]): number => rows.reduce((sum, row) => sum + row.n, 0);
  return { paymentCount: total(paid), pixChargeCount: total(charged) };
}
