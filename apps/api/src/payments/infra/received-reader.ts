import { and, between, eq, sql } from "drizzle-orm";
import type { Database } from "../../db/database";
import { payments } from "./schema";

/** Total confirmado em um dia (data de pagamento `paidAt`). */
export type ReceivedOnDay = { readonly date: string; readonly totalCents: number };

/** Soma dos pagamentos CONFIRMED por `paid_at` no intervalo fechado [from, to]; dia sem pagamento fica fora. */
export async function readReceivedByDay(db: Database, from: string, to: string): Promise<ReceivedOnDay[]> {
  const rows = await db
    .select({ date: payments.paidAt, total: sql<string>`sum(${payments.amountCents})` })
    .from(payments)
    .where(and(eq(payments.status, "CONFIRMED"), between(payments.paidAt, from, to)))
    .groupBy(payments.paidAt)
    .orderBy(payments.paidAt);
  return rows.map((row) => ({ date: row.date, totalCents: Number(row.total) }));
}
