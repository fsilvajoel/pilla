import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../../db/database";
import { sumCents } from "./account-balances";
import { BASE_ACCOUNT_ID } from "./account-repository";
import { accounts, ledgerEntries } from "./schema";

export type MonthLedgerTotals = {
  readonly interestCents: number;
  readonly lateChargesCents: number;
  readonly recoveredCents: number;
};

/**
 * Data que define o mês de cada lançamento. O REPAYMENT conta na própria `entry_date`. O REVERSAL de pagamento
 * desfaz o mês do pagamento original: usa a `entry_date` do REPAYMENT de mesmo `source_id` e componente (o vínculo já
 * existe). Sem REPAYMENT correspondente (ou de outra origem), cai na própria `entry_date`.
 */
const attributedDate = sql<string>`case
  when ${ledgerEntries.type} = 'REVERSAL' and ${ledgerEntries.sourceType} = 'PAYMENT' then coalesce(
    (select min(orig.entry_date) from treasury.ledger_entries orig
      where orig.type = 'REPAYMENT' and orig.source_type = 'PAYMENT'
        and orig.source_id = ${ledgerEntries.sourceId} and orig.component = ${ledgerEntries.component}),
    ${ledgerEntries.entryDate})
  else ${ledgerEntries.entryDate} end`;

/** REPAYMENT mais REVERSAL (ambos com sinal) por componente no mês (ver `attributedDate`), só das contas ativas. */
export async function monthLedgerTotals(
  db: Database,
  monthStart: string,
  monthEnd: string,
): Promise<MonthLedgerTotals> {
  const rows = await db
    .select({ component: ledgerEntries.component, total: sumCents })
    .from(ledgerEntries)
    .innerJoin(accounts, eq(accounts.id, ledgerEntries.accountId))
    .where(
      and(
        eq(accounts.active, true),
        inArray(ledgerEntries.type, ["REPAYMENT", "REVERSAL"]),
        sql`${attributedDate} >= ${monthStart}::date`,
        sql`${attributedDate} <= ${monthEnd}::date`,
      ),
    )
    .groupBy(ledgerEntries.component);
  const totalOf = (component: string): number => rows.find((row) => row.component === component)?.total ?? 0;
  return {
    interestCents: totalOf("INTEREST"),
    lateChargesCents: totalOf("LATE_CHARGES"),
    recoveredCents: totalOf("RECOVERY"),
  };
}

/** Teto de capital comprometido da conta base (`BASE_ACCOUNT_ID`); nulo sem a conta ou sem teto. */
export async function baseAccountMaxCommittedBps(db: Database): Promise<number | null> {
  const rows = await db
    .select({ maxCommittedBps: accounts.maxCommittedBps })
    .from(accounts)
    .where(eq(accounts.id, BASE_ACCOUNT_ID));
  return rows[0]?.maxCommittedBps ?? null;
}
