import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { accounts } from "../infra/schema";

export type AccountPixKey = { readonly active: boolean; readonly pixKeyId: string | null };

/** Situação da conta e chave Pix vinculada (E18 D2); `null` se a conta não existe. Só o id da chave sai de `treasury`. */
export async function findAccountPixKey(
  db: PgDatabase<PgQueryResultHKT>,
  accountId: string,
): Promise<AccountPixKey | null> {
  const rows = await db
    .select({ active: accounts.active, pixKeyId: accounts.pixKeyId })
    .from(accounts)
    .where(eq(accounts.id, accountId));
  return rows[0] ?? null;
}
