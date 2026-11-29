import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { pixKeys } from "../infra/schema";

/** Se a chave Pix existe (RF-67); só o fato sai de `people`, nunca a linha nem o valor da chave (ADR-0002). */
export async function pixKeyExists(db: PgDatabase<PgQueryResultHKT>, id: string): Promise<boolean> {
  const rows = await db.select({ id: pixKeys.id }).from(pixKeys).where(eq(pixKeys.id, id));
  return rows.length > 0;
}
