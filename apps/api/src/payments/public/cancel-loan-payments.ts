import { and, asc, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { paymentReversedV1 } from "@pilla/schemas";
import { writeOutboxEvent } from "../../core/infra/outbox-writer";
import type { RequestActor } from "../../core/public/actor";
import { recordAudit } from "../../core/public/audit";
import { newId } from "../../core/public/ids";
import { auditOf } from "../application/payments-service";
import { markAllocationsReversed, markPaymentRejected, markPaymentReversed } from "../infra/payment-repository";
import { payments } from "../infra/schema";

type Tx = PgDatabase<PgQueryResultHKT>;

/** Pagamento do contrato que o cancelamento estorna (CONFIRMED) ou rejeita (PENDING_REVIEW), ADR-0025. */
export type PaymentToCancel = {
  readonly id: string;
  readonly paidAt: string;
  readonly amountCents: number;
  readonly status: "CONFIRMED" | "PENDING_REVIEW";
};

const OPEN_STATUSES = ["CONFIRMED", "PENDING_REVIEW"] as const;

async function openPayments(db: Tx, loanId: string, lock: boolean) {
  const query = db
    .select()
    .from(payments)
    .where(and(eq(payments.loanId, loanId), inArray(payments.status, [...OPEN_STATUSES])))
    .orderBy(asc(payments.paidAt), asc(payments.createdAt), asc(payments.id));
  return lock ? query.for("update") : query;
}

/** Pagamentos que o cancelamento do contrato vai estornar ou rejeitar, para a tela de confirmação (ADR-0025). */
export async function paymentsToCancel(db: Tx, loanId: string): Promise<PaymentToCancel[]> {
  const rows = await openPayments(db, loanId, false);
  return rows.map((row) => ({
    id: row.id,
    paidAt: row.paidAt,
    amountCents: row.amountCents,
    status: row.status === "CONFIRMED" ? "CONFIRMED" : "PENDING_REVIEW",
  }));
}

/**
 * Cancelamento de contrato (ADR-0025), na transação de quem chama, com o contrato já travado: estorna cada pagamento
 * CONFIRMED (marca as alocações e o pagamento, grava auditoria e o `PaymentReversed` que o Caixa espelha) e rejeita
 * cada aviso em conferência. Nada é apagado (RN-R07). O contrato não é reaberto. Devolve quantos foram tratados.
 */
export async function cancelLoanPayments(
  tx: Tx,
  input: { readonly loanId: string; readonly reason: string; readonly actor: RequestActor; readonly now: Date },
): Promise<number> {
  const { loanId, reason, actor, now } = input;
  const rows = await openPayments(tx, loanId, true);
  for (const current of rows) {
    if (current.status === "PENDING_REVIEW") {
      const rejected = await markPaymentRejected(tx, current.id, {
        rejectedAt: now,
        rejectedBy: actor.adminUserId,
        reason,
      });
      await recordAudit(tx, auditOf(actor, rejected, now, "payment.rejected", current, { reason }));
      continue;
    }
    const marked = await markAllocationsReversed(tx, current.id, now);
    const reversed = await markPaymentReversed(tx, current.id, {
      reversedAt: now,
      reversedBy: actor.adminUserId,
      reason,
    });
    await recordAudit(tx, auditOf(actor, reversed, now, "payment.reversed", current, { reason }));
    await writeOutboxEvent(
      tx,
      paymentReversedV1.parse({
        id: newId(),
        type: "PaymentReversed",
        version: 1,
        occurredAt: now.toISOString(),
        aggregateId: current.id,
        payload: {
          paymentId: current.id,
          loanId,
          accountId: reversed.accountId,
          amountCents: reversed.amountCents,
          allocations: marked.map((item) => ({
            installmentId: item.installmentId,
            lateChargesCents: item.lateChargesCents,
            interestCents: item.interestCents,
            principalCents: item.principalCents,
          })),
          reason,
        },
      }),
    );
  }
  return rows.length;
}
