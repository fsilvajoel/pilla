import { and, desc, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { sumCents } from "./account-balances";
import type { Database } from "../../db/database";
import { accounts, ledgerEntries } from "./schema";

/** Conta base ativa do MVP (PEND-01), com id fixo para o seed ser idempotente. */
export const BASE_ACCOUNT_ID = "00000000-0000-7000-8003-000000000001";
export const BASE_ACCOUNT_NAME = "Conta principal";

export type AccountSummaryRow = {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly balanceCents: number;
  readonly pixKeyId: string | null;
  readonly version: number;
};

/** Cria a conta base se ainda não existir; pode rodar quantas vezes for preciso. */
export async function seedBaseAccount(db: Database): Promise<void> {
  await db.insert(accounts).values({ id: BASE_ACCOUNT_ID, name: BASE_ACCOUNT_NAME }).onConflictDoNothing();
}

const summaryColumns = {
  id: accounts.id,
  name: accounts.name,
  active: accounts.active,
  balanceCents: sumCents,
  pixKeyId: accounts.pixKeyId,
  version: accounts.version,
};

/** Contas com as ativas primeiro; dentro de cada grupo, por nome. O saldo é a soma do ledger (ADR-0005); sem lançamentos, 0. */
export async function listAccounts(db: Database): Promise<AccountSummaryRow[]> {
  return db
    .select(summaryColumns)
    .from(accounts)
    .leftJoin(ledgerEntries, eq(ledgerEntries.accountId, accounts.id))
    .groupBy(accounts.id)
    .orderBy(desc(accounts.active), accounts.name);
}

/** Uma conta no mesmo formato da lista, ou `null` se não existir. */
export async function findAccountSummary(db: Database, id: string): Promise<AccountSummaryRow | null> {
  const rows = await db
    .select(summaryColumns)
    .from(accounts)
    .leftJoin(ledgerEntries, eq(ledgerEntries.accountId, accounts.id))
    .where(eq(accounts.id, id))
    .groupBy(accounts.id);
  return rows[0] ?? null;
}

/** Trava a conta até o fim da transação e devolve a chave Pix e a versão atuais (RF-67), ou `null` se não existir. */
export async function lockAccountPixKey(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
): Promise<{ readonly pixKeyId: string | null; readonly version: number } | null> {
  const rows = await tx
    .select({ pixKeyId: accounts.pixKeyId, version: accounts.version })
    .from(accounts)
    .where(eq(accounts.id, id))
    .for("update");
  return rows[0] ?? null;
}

/** Grava a chave Pix (ou `null`), sobe a versão e a data de alteração da conta. */
export async function updateAccountPixKey(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
  pixKeyId: string | null,
  version: number,
  now: Date,
): Promise<void> {
  await tx.update(accounts).set({ pixKeyId, version, updatedAt: now }).where(eq(accounts.id, id));
}

export async function isActiveAccountRow(db: PgDatabase<PgQueryResultHKT>, id: string): Promise<boolean> {
  const rows = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, id), eq(accounts.active, true)));
  return rows.length > 0;
}
