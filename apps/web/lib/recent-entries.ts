import type { AccountStatementEntry } from "@pilla/schemas";
import { getAccountStatement, listAccounts } from "@/lib/api/treasury";

/** Quantidade de lançamentos mostrados no painel inicial (RF-31). */
const RECENT_COUNT = 5;

/** Últimos lançamentos da conta base ativa (RF-31): pede somente os `RECENT_COUNT` mais recentes,
 *  na ordem em que a API devolve (mais novo primeiro), sem janela de datas nem paginação. */
export async function loadRecentEntries(): Promise<AccountStatementEntry[]> {
  const accounts = await listAccounts();
  const account = accounts.items.find((item) => item.active);
  if (account === undefined) return [];
  const statement = await getAccountStatement(account.id, { limit: RECENT_COUNT });
  return statement.items.slice(0, RECENT_COUNT);
}
