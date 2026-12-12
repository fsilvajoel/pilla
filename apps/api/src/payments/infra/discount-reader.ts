import { and, between, eq, sql } from "drizzle-orm";
import type { Database } from "../../db/database";
import { payments } from "./schema";

/** Soma de `discount_cents` dos pagamentos CONFIRMED com `paid_at` no intervalo fechado [from, to] (RF-24, RN-D09). */
export async function readDiscountsGranted(db: Database, from: string, to: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${payments.discountCents}), 0)` })
    .from(payments)
    .where(and(eq(payments.status, "CONFIRMED"), between(payments.paidAt, from, to)));
  // agregado sem GROUP BY: sempre uma linha, com `coalesce` para nenhum pagamento
  return Number(row?.total);
}
