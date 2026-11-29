import { and, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { payments, type PaymentRow } from "./schema";

type Db = PgDatabase<PgQueryResultHKT>;

export type NewPortalPayment = typeof payments.$inferInsert;

/** Há aviso do portal em conferência no contrato (E18 D6); o índice `payments_portal_pending_review_loan_key` o garante único. */
export async function hasPendingPortalNotice(db: Db, loanId: string): Promise<boolean> {
  const rows = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.loanId, loanId), eq(payments.status, "PENDING_REVIEW"), eq(payments.channel, "PORTAL")))
    .limit(1);
  return rows.length > 0;
}

/**
 * Trava os avisos da pessoa até o fim da transação: a contagem do dia e o insert não correm em paralelo, nem entre
 * contratos diferentes (E18 D6). Mesmo padrão do limite de login por IP (`pg_advisory_xact_lock`).
 */
export async function lockPersonNotices(db: Db, personId: string): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`pix-notice:${personId}`}))`);
}

/** Grava o pagamento avisado pelo portal. */
export async function insertPortalPayment(db: Db, row: NewPortalPayment): Promise<PaymentRow> {
  const rows = await db.insert(payments).values(row).returning();
  const stored = rows[0];
  if (stored === undefined) throw new Error("portal payment insert returned no row");
  return stored;
}

/** `true` se o erro é a violação do índice de um aviso pendente por contrato (corrida entre dois avisos). */
export function isPendingNoticeConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("cause" in error)) return false;
  const cause = error.cause;
  if (typeof cause !== "object" || cause === null || !("code" in cause) || !("constraint" in cause)) return false;
  return cause.code === "23505" && cause.constraint === "payments_portal_pending_review_loan_key";
}
