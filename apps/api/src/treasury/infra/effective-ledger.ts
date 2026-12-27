import { sql, type SQL } from "drizzle-orm";
import { ledgerEntries } from "./schema";

/**
 * Regra central do lançamento anulado (glossário: "Lançamento anulado"). Dentro de cada (source_type, source_id,
 * component), os originais (REPAYMENT/DISBURSEMENT) e os estornos (REVERSAL) são ordenados por (created_at, id) e o
 * k-ésimo estorno casa com o k-ésimo original, só se estorno.amount = -original.amount. Os dois do par são anulados.
 * Estorno órfão, parcial ou duplicado excedente e lançamento manual (sem origem) nunca são anulados.
 * Subconsulta (sem view, sem migração) que devolve os ids anulados.
 */
export const voidedEntryIds: SQL = sql`(
  with sourced as (
    select id, source_type, source_id, component, amount_cents, (type = 'REVERSAL') as is_reversal,
      row_number() over (
        partition by source_type, source_id, component, (type = 'REVERSAL') order by created_at, id
      ) as rn
    from treasury.ledger_entries
    where source_type is not null and source_id is not null and type in ('REPAYMENT', 'DISBURSEMENT', 'REVERSAL')
  ),
  pairs as (
    select o.id as original_id, r.id as reversal_id
    from sourced o
    join sourced r
      on r.is_reversal and not o.is_reversal
      and r.source_type = o.source_type and r.source_id = o.source_id
      and r.component is not distinct from o.component
      and r.rn = o.rn and r.amount_cents = -o.amount_cents
  )
  select original_id from pairs union all select reversal_id from pairs
)`;

/** Verdadeiro quando a linha de `ledger_entries` é anulada (ela ou o estorno dela). */
export const isVoided: SQL<boolean> = sql<boolean>`${ledgerEntries.id} in ${voidedEntryIds}`;

/** Valor com efeito: zero para lançamento anulado. */
export const effectiveAmountCents: SQL<number> = sql<number>`(case when ${isVoided} then 0 else ${ledgerEntries.amountCents} end)`;
