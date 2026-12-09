import { desc } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { defaultTerms, type DefaultTermsRow } from "./schema";

export type DefaultTermsInsert = typeof defaultTerms.$inferInsert;

/** Condições padrão vigentes (maior effective_from, desempate por id desc); null quando a tabela está vazia. */
export async function findCurrentDefaultTerms(db: PgDatabase<PgQueryResultHKT>): Promise<DefaultTermsRow | null> {
  const rows = await db
    .select()
    .from(defaultTerms)
    .orderBy(desc(defaultTerms.effectiveFrom), desc(defaultTerms.id))
    .limit(1);
  return rows[0] ?? null;
}

/** Nova vigência: só insere, nunca altera linha existente (ADR-0006). */
export async function insertDefaultTerms(db: PgDatabase<PgQueryResultHKT>, row: DefaultTermsInsert): Promise<void> {
  await db.insert(defaultTerms).values(row);
}

/** Identificador de sistema, o mesmo do seed de desenvolvimento, usado como autor das condições iniciais. */
export const SYSTEM_ACTOR_ID = "00000000-0000-7000-8000-000000000000";
export const INITIAL_DEFAULT_TERMS_ID = "00000000-0000-7000-8003-000000000001";

/** Primeira versão (RF-40): multa 2%, mora 1% a.m., sem carência, taxa sugerida 10% a.m., passo de R$ 5,00. */
export const INITIAL_DEFAULT_TERMS: DefaultTermsInsert = {
  id: INITIAL_DEFAULT_TERMS_ID,
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 0,
  suggestedMonthlyRateBps: 1000,
  roundingStepCents: 500,
  effectiveFrom: new Date("2026-01-01T00:00:00Z"),
  createdBy: SYSTEM_ACTOR_ID,
};

/**
 * Cria a versão inicial só quando a tabela está vazia; nunca altera nem soma a uma linha existente
 * (ADR-0006). Idempotente: pode rodar a cada subida da API. Devolve se inseriu.
 */
export async function seedInitialDefaultTerms(db: PgDatabase<PgQueryResultHKT>): Promise<boolean> {
  if ((await findCurrentDefaultTerms(db)) !== null) return false;
  const inserted = await db
    .insert(defaultTerms)
    .values(INITIAL_DEFAULT_TERMS)
    .onConflictDoNothing({ target: defaultTerms.id })
    .returning({ id: defaultTerms.id });
  return inserted.length > 0;
}
