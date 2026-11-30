import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { isActiveAccountRow } from "../infra/account-repository";

/** Verdadeiro só para conta existente e ativa. */
export function isActiveAccount(db: PgDatabase<PgQueryResultHKT>, id: string): Promise<boolean> {
  return isActiveAccountRow(db, id);
}
