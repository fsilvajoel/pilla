import { and, count, eq, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { payments, pixCharges, type PixChargeRow } from "./schema";

type Db = PgDatabase<PgQueryResultHKT>;

/** Cobrança a gravar: a versão da chave é obrigatória (o default do banco vale só para as linhas antigas). */
export type NewPixChargeRow = typeof pixCharges.$inferInsert & { readonly receiverVersion: number };

/** Os campos que identificam a cobrança do dia ainda sem aviso (índice único parcial, ADR-0018 e ADR-0020). */
export type PixChargeDayKey = {
  readonly loanId: string;
  readonly option: string;
  readonly amountCents: number;
  readonly chargeDate: string;
  readonly accountId: string;
  readonly receiverVersion: number;
};

const sameDay = (key: PixChargeDayKey) =>
  and(
    eq(pixCharges.loanId, key.loanId),
    eq(pixCharges.option, key.option),
    eq(pixCharges.amountCents, key.amountCents),
    eq(pixCharges.chargeDate, key.chargeDate),
    eq(pixCharges.accountId, key.accountId),
    eq(pixCharges.receiverVersion, key.receiverVersion),
    isNull(pixCharges.paymentId),
  );

/** Cobrança sem aviso com a mesma chave do dia; `null` se não existe (a já avisada não é reaproveitada). */
export async function findPixChargeByDay(db: Db, key: PixChargeDayKey): Promise<PixChargeRow | null> {
  const rows = await db.select().from(pixCharges).where(sameDay(key));
  return rows[0] ?? null;
}

/**
 * Grava a cobrança. Se outra requisição gravou a mesma do dia primeiro (E18-F02 A4), o ON CONFLICT na chave do dia
 * não grava nada e a linha guardada é relida: a cobrança é uma só. Colisão de txid ou id continua erro.
 */
export async function insertPixChargeOnce(db: Db, row: NewPixChargeRow): Promise<PixChargeRow> {
  const inserted = await db
    .insert(pixCharges)
    .values(row)
    .onConflictDoNothing({
      target: [
        pixCharges.loanId,
        pixCharges.option,
        pixCharges.amountCents,
        pixCharges.chargeDate,
        pixCharges.accountId,
        pixCharges.receiverVersion,
      ],
      where: sql`${pixCharges.paymentId} IS NULL`,
    })
    .returning();
  const stored = inserted[0] ?? (await findPixChargeByDay(db, row));
  if (stored === null) throw new Error("pix charge insert returned no row");
  return stored;
}

/** Cobrança por id; com `forUpdate` trava a linha até o fim da transação (aviso repetido, E18 D6). */
export async function findPixChargeById(db: Db, id: string, forUpdate: boolean): Promise<PixChargeRow | null> {
  const query = db.select().from(pixCharges).where(eq(pixCharges.id, id));
  const rows = await (forUpdate ? query.for("update") : query);
  return rows[0] ?? null;
}

/** Liga a cobrança ao pagamento avisado; `null` se ela já estava ligada (ou não existe). */
export async function linkPixChargeToPayment(db: Db, id: string, paymentId: string): Promise<PixChargeRow | null> {
  const rows = await db
    .update(pixCharges)
    .set({ paymentId })
    .where(and(eq(pixCharges.id, id), isNull(pixCharges.paymentId)))
    .returning();
  return rows[0] ?? null;
}

/**
 * Avisos do portal da pessoa no dia (E18 D6): cobranças do dia da pessoa já ligadas a um pagamento. O limite de
 * três por dia é aplicado pelo serviço.
 */
export async function countPortalNoticesOfDay(db: Db, personId: string, chargeDate: string): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(pixCharges)
    .innerJoin(payments, eq(payments.id, pixCharges.paymentId))
    .where(and(eq(pixCharges.personId, personId), eq(pixCharges.chargeDate, chargeDate)));
  return rows[0]?.total ?? 0;
}
