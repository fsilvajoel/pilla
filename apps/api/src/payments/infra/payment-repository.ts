import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { recordAudit, type AuditEntry } from "../../core/public/audit";
import type { Database } from "../../db/database";
import { paymentAllocations, payments, pixCharges, type PaymentRow } from "./schema";

export type NewPaymentRow = typeof payments.$inferInsert;

/** Filtros e página de GET /payments (já validados); `afterId` é o último item da página anterior. */
export type PaymentPageParams = {
  readonly status: string | null;
  readonly loanId: string | null;
  readonly personIds: readonly string[];
  readonly limit: number;
  readonly afterId: string | null;
};

/** Pagamento com a Idempotency-Key dada, se houver (E11 D8). */
export async function findPaymentByIdempotencyKey(db: Database, key: string): Promise<PaymentRow | null> {
  const rows = await db.select().from(payments).where(eq(payments.idempotencyKey, key));
  return rows[0] ?? null;
}

/**
 * Grava o pagamento e a auditoria na mesma transação. Se a Idempotency-Key já existe (outra requisição gravou
 * primeiro), a chave única do banco devolve a linha guardada e nada mais é gravado.
 */
export function insertPaymentWithAudit(
  db: Database,
  row: NewPaymentRow,
  auditOf: (stored: PaymentRow) => AuditEntry,
  lock?: (tx: PgDatabase<PgQueryResultHKT>) => Promise<unknown>,
): Promise<PaymentRow> {
  return db.transaction(async (tx) => {
    // ADR-0022: quem chama trava o contrato antes de gravar, na mesma transação (corrida com a edição do contrato).
    if (lock !== undefined) await lock(tx);
    const rows = await tx
      .insert(payments)
      .values(row)
      .onConflictDoUpdate({
        target: payments.idempotencyKey,
        set: { idempotencyKey: sql`excluded.idempotency_key` },
      })
      .returning();
    const stored = rows[0];
    if (stored === undefined) throw new Error("payment insert returned no row");
    if (stored.id === row.id) await recordAudit(tx, auditOf(stored));
    return stored;
  });
}

// Fila de conferência primeiro (0), depois os demais (1).
const rankOf = sql`(case when ${payments.status} = 'PENDING_REVIEW' then 0 else 1 end)`;

/**
 * Página de pagamentos (RFC-004 §3). Ordem: PENDING_REVIEW do mais antigo para o mais novo, depois os demais do
 * mais novo para o mais antigo; empate pelo id. O cursor é o id do último item: a posição dele sai do próprio banco,
 * sem perder a precisão do instante. Lê `limit + 1` linhas para saber se há próxima página.
 */
export async function selectPaymentPage(db: Database, params: PaymentPageParams): Promise<PaymentRow[]> {
  const conditions: (SQL | undefined)[] = [
    params.status === null ? undefined : eq(payments.status, params.status),
    params.loanId === null ? undefined : eq(payments.loanId, params.loanId),
    params.personIds.length === 0 ? undefined : inArray(payments.personId, params.personIds),
  ];
  if (params.afterId !== null) {
    const id = params.afterId;
    const anchorRank = sql`(select case when status = 'PENDING_REVIEW' then 0 else 1 end from payments.payments where id = ${id})`;
    const anchorAt = sql`(select created_at from payments.payments where id = ${id})`;
    const here = sql`(${payments.createdAt}, ${payments.id})`;
    const anchor = sql`(${anchorAt}, ${id}::uuid)`;
    conditions.push(
      sql`(${rankOf} > ${anchorRank} or (${rankOf} = ${anchorRank} and (
        (${rankOf} = 0 and ${here} > ${anchor}) or (${rankOf} = 1 and ${here} < ${anchor}))))`,
    );
  }
  const pending = sql`${payments.status} = 'PENDING_REVIEW'`;
  return db
    .select()
    .from(payments)
    .where(and(...conditions))
    .orderBy(
      asc(rankOf),
      asc(sql`case when ${pending} then ${payments.createdAt} end`),
      desc(sql`case when not ${pending} then ${payments.createdAt} end`),
      asc(sql`case when ${pending} then ${payments.id} end`),
      desc(sql`case when not ${pending} then ${payments.id} end`),
    )
    .limit(params.limit + 1);
}

export type NewAllocationRow = typeof paymentAllocations.$inferInsert;

/** Pagamento por id, sem travar a linha. */
export async function findPaymentById(db: PgDatabase<PgQueryResultHKT>, id: string): Promise<PaymentRow | null> {
  const rows = await db.select().from(payments).where(eq(payments.id, id));
  return rows[0] ?? null;
}

/** Lê o pagamento travando a linha até o fim da transação de quem chama (confirmação, E11 D4). */
export async function findPaymentForUpdate(tx: PgDatabase<PgQueryResultHKT>, id: string): Promise<PaymentRow | null> {
  const rows = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
  return rows[0] ?? null;
}

/** Marca o pagamento CONFIRMED, soma 1 em version e grava a recuperação (RN-C20). */
export async function markPaymentConfirmed(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
  change: { readonly confirmedAt: Date | SQL; readonly confirmedBy: string; readonly isRecovery: boolean },
): Promise<PaymentRow> {
  const rows = await tx
    .update(payments)
    .set({
      status: "CONFIRMED",
      confirmedAt: change.confirmedAt,
      confirmedBy: change.confirmedBy,
      isRecovery: change.isRecovery,
      version: sql`${payments.version} + 1`,
      updatedAt: sql`now()`,
    })
    .where(eq(payments.id, id))
    .returning();
  const stored = rows[0];
  if (stored === undefined) throw new Error("payment confirm returned no row");
  return stored;
}

/** Marca o pagamento REJECTED com o motivo, soma 1 em version; sem efeito financeiro (RN-R01). */
export async function markPaymentRejected(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
  change: { readonly rejectedAt: Date; readonly rejectedBy: string; readonly reason: string },
): Promise<PaymentRow> {
  const rows = await tx
    .update(payments)
    .set({
      status: "REJECTED",
      rejectedAt: change.rejectedAt,
      rejectedBy: change.rejectedBy,
      rejectionReason: change.reason,
      version: sql`${payments.version} + 1`,
      updatedAt: sql`now()`,
    })
    .where(eq(payments.id, id))
    .returning();
  const stored = rows[0];
  if (stored === undefined) throw new Error("payment reject returned no row");
  return stored;
}

/** Grava a alocação do pagamento por parcela tocada. */
export async function insertAllocations(tx: PgDatabase<PgQueryResultHKT>, rows: NewAllocationRow[]): Promise<void> {
  await tx.insert(paymentAllocations).values(rows);
}

/** Marca o pagamento REVERSED com o motivo, soma 1 em version; a linha fica (RN-R07, ADR-0006). */
export async function markPaymentReversed(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
  change: { readonly reversedAt: Date; readonly reversedBy: string; readonly reason: string },
): Promise<PaymentRow> {
  const rows = await tx
    .update(payments)
    .set({
      status: "REVERSED",
      reversedAt: change.reversedAt,
      reversedBy: change.reversedBy,
      reversalReason: change.reason,
      version: sql`${payments.version} + 1`,
      updatedAt: sql`now()`,
    })
    .where(eq(payments.id, id))
    .returning();
  const stored = rows[0];
  if (stored === undefined) throw new Error("payment reverse returned no row");
  return stored;
}

/** Marca `reversed_at` nas alocações ainda abertas do pagamento e devolve as marcadas; nada é apagado (RN-R07). */
export async function markAllocationsReversed(
  tx: PgDatabase<PgQueryResultHKT>,
  paymentId: string,
  reversedAt: Date,
): Promise<(typeof paymentAllocations.$inferSelect)[]> {
  return tx
    .update(paymentAllocations)
    .set({ reversedAt })
    .where(and(eq(paymentAllocations.paymentId, paymentId), isNull(paymentAllocations.reversedAt)))
    .returning();
}

/** Data, valor e forma de um pagamento confirmado: o que o portal mostra e nada mais (E15 D9). */
export type ConfirmedPaymentView = { readonly paidAt: string; readonly amountCents: number; readonly method: string };

/** Pagamentos CONFIRMED e não estornados do contrato, os mais antigos primeiro (desempate pelo id). */
export async function selectConfirmedPayments(
  db: PgDatabase<PgQueryResultHKT>,
  loanId: string,
): Promise<ConfirmedPaymentView[]> {
  return db
    .select({ paidAt: payments.paidAt, amountCents: payments.amountCents, method: payments.method })
    .from(payments)
    .where(and(eq(payments.loanId, loanId), eq(payments.status, "CONFIRMED"), isNull(payments.reversedAt)))
    .orderBy(asc(payments.paidAt), asc(payments.id));
}

/** txid da cobrança Pix de cada pagamento avisado pelo portal, numa só consulta (sem N+1); ausente = sem txid. */
export async function findTxidsByPaymentIds(
  db: PgDatabase<PgQueryResultHKT>,
  paymentIds: readonly string[],
): Promise<Map<string, string>> {
  if (paymentIds.length === 0) return new Map();
  const rows = await db
    .select({ paymentId: payments.id, txid: pixCharges.txid })
    .from(pixCharges)
    .innerJoin(payments, eq(payments.id, pixCharges.paymentId))
    .where(inArray(pixCharges.paymentId, [...paymentIds]));
  return new Map(rows.map((row) => [row.paymentId, row.txid]));
}
