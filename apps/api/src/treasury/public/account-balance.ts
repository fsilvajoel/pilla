import type { Database } from "../../db/database";
import { activeBalanceTotal } from "../infra/account-balances";

/** Soma dos saldos das contas ativas em centavos. */
export function totalBalanceCents(db: Database): Promise<number> {
  return activeBalanceTotal(db);
}
