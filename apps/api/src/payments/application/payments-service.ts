import { Inject, Injectable } from "@nestjs/common";
import { daysBetween, isoDate, openEndedBalance } from "@pilla/finance";
import {
  idSchema,
  installmentPaidV1,
  paymentConfirmedV1,
  paymentKindSchema,
  paymentReversedV1,
  type PaymentAllocation,
  type AllocationPreviewRequest,
  type AllocationPreviewResponse,
  type CreatePaymentRequest,
  type PaymentListQuery,
  type PaymentListResponse,
  type PaymentResponse,
  type RejectPaymentRequest,
  type ReversePaymentRequest,
} from "@pilla/schemas";
import { isReversalBlocked, reopensOnReversal } from "../../lending/domain/reversal";
import { ProblemException } from "../../core/http/problem-exception";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { RequestActor } from "../../core/public/actor";
import { recordAudit, type AuditEntry } from "../../core/public/audit";
import { writeOutboxEvent } from "../../core/infra/outbox-writer";
import { newId } from "../../core/public/ids";
import { DATABASE, type Database } from "../../db/database";
import { findLoanNumbers, loadLoanForPayment, type PaymentLoan } from "../../lending/public/loan-for-payment";
import { todayInBrasilia } from "../../lending/public/brasilia-today";
import { ensureOpenEndedInstallments } from "../../lending/public/ensure-open-ended";
import { openInstallmentsWithHistory } from "../../lending/public/open-installments";
import { markLoanPaidOff } from "../../lending/public/mark-loan-paid-off";
import { reopenLoan } from "../../lending/public/reopen-loan";
import { findPersonIdsByName, findPersonNames } from "../../people/public/person-lookup";
import { isActiveAccount } from "../../treasury/public/account-lookup";
import {
  findPaymentByIdempotencyKey,
  findPaymentForUpdate,
  findTxidsByPaymentIds,
  insertAllocations,
  insertPaymentWithAudit,
  markAllocationsReversed,
  markPaymentConfirmed,
  markPaymentRejected,
  markPaymentReversed,
  selectPaymentPage,
} from "../infra/payment-repository";
import type { PaymentRow } from "../infra/schema";
import { toListItem, toPaymentResponse } from "./payment-views";
import { confirmedAllocationsByLoan, confirmedPrepaymentsByLoan } from "../public/confirmed-allocations";
import { openEndedPictureOf } from "./open-ended-picture";
import { previewAllocation, previewForLoan } from "./preview-allocation";

function invalid(field: string, message: string): ProblemException {
  return new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [{ field, message }]);
}

/** Id do último item da página, em base64 (opaco para quem chama). */
const encodeCursor = (id: string): string => Buffer.from(id, "utf8").toString("base64");

function decodeCursor(cursor: string): string {
  const id = idSchema.safeParse(Buffer.from(cursor, "base64").toString("utf8"));
  if (!id.success) throw invalid("cursor", "Cursor inválido.");
  return id.data;
}

/** Trava o pagamento e confere o status esperado e a versão do If-Match (E11 D4). */
async function lockPayment(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
  expectedVersion: number | null,
  expected: {
    readonly status: string;
    readonly code: "PAYMENT_NOT_PENDING" | "PAYMENT_NOT_CONFIRMED";
    readonly message: string;
  },
): Promise<PaymentRow> {
  const current = await findPaymentForUpdate(tx, id);
  if (current === null) throw new ProblemException("NOT_FOUND", "Recurso não encontrado.");
  if (current.status !== expected.status) throw new ProblemException(expected.code, expected.message);
  if (expectedVersion === null || expectedVersion !== current.version) {
    throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");
  }
  return current;
}

/** Confirmação e rejeição: PENDING_REVIEW. */
function lockPendingPayment(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
  expectedVersion: number | null,
): Promise<PaymentRow> {
  return lockPayment(tx, id, expectedVersion, {
    status: "PENDING_REVIEW",
    code: "PAYMENT_NOT_PENDING",
    message: "O pagamento não está em conferência.",
  });
}

/** Estorno: CONFIRMED. */
function lockConfirmedPayment(
  tx: PgDatabase<PgQueryResultHKT>,
  id: string,
  expectedVersion: number | null,
): Promise<PaymentRow> {
  return lockPayment(tx, id, expectedVersion, {
    status: "CONFIRMED",
    code: "PAYMENT_NOT_CONFIRMED",
    message: "O pagamento não está confirmado.",
  });
}

export function auditSnapshot(row: PaymentRow): Record<string, unknown> {
  return {
    id: row.id,
    loanId: row.loanId,
    personId: row.personId,
    accountId: row.accountId,
    paidAt: row.paidAt,
    amountCents: row.amountCents,
    method: row.method,
    kind: row.kind,
    channel: row.channel,
    status: row.status,
    isRecovery: row.isRecovery,
    discountCents: row.discountCents,
    discountReason: row.discountReason,
    version: row.version,
  };
}

export function auditOf(
  actor: RequestActor,
  row: PaymentRow,
  at: Date,
  action: string,
  before: PaymentRow | null,
  extra: Record<string, unknown> = {},
): AuditEntry {
  return {
    id: newId(),
    actorType: "ADMIN",
    actorId: actor.adminUserId,
    action,
    entityType: "payment",
    entityId: row.id,
    before: before === null ? null : auditSnapshot(before),
    after: { ...auditSnapshot(row), ...extra },
    at,
    ip: actor.ip,
  };
}

async function loadLoanOrFail(
  db: PgDatabase<PgQueryResultHKT>,
  loanId: string,
  forUpdate: boolean,
): Promise<PaymentLoan> {
  const loan = await loadLoanForPayment(db, loanId, { forUpdate });
  if (loan === null) throw new ProblemException("NOT_FOUND", "Recurso não encontrado.");
  return loan;
}

/**
 * Saldo total em aberto do contrato depois do estorno (principal + juros + encargos devidos em `today`, mais o
 * principal não parcelado), em centavos. Mesma conta da quitação na confirmação (`openEndedBalance`).
 */
async function totalOutstandingAfterReversal(
  tx: PgDatabase<PgQueryResultHKT>,
  loan: PaymentLoan,
  today: string,
): Promise<bigint> {
  const prepayments = loan.openEnded === null ? [] : await confirmedPrepaymentsByLoan(tx, loan.id);
  const picture = openEndedPictureOf(loan, prepayments, today);
  const opens = openInstallmentsWithHistory(picture.installments, await confirmedAllocationsByLoan(tx, loan.id));
  return openEndedBalance(opens, picture.unscheduled, loan.lateTerms, isoDate(today));
}

/** A chave só repete o mesmo pedido: contrato, conta, data, valor, forma, desconto e motivo iguais aos do pagamento já gravado. */
function sameRequest(row: PaymentRow, request: CreatePaymentRequest): boolean {
  return (
    row.loanId === request.loanId &&
    row.accountId === request.accountId &&
    row.paidAt === request.paidAt &&
    row.amountCents === request.amountCents &&
    row.method === request.method &&
    row.kind === (request.kind ?? "REGULAR") &&
    row.discountCents === (request.discountCents ?? 0) &&
    row.discountReason === (request.discountReason ?? null)
  );
}

function assertSameRequest(row: PaymentRow, request: CreatePaymentRequest): void {
  if (!sameRequest(row, request)) {
    throw new ProblemException("IDEMPOTENCY_KEY_REUSED", "Idempotency-Key já usada em outro pedido.");
  }
}

type ReversedAllocation = Awaited<ReturnType<typeof markAllocationsReversed>>[number];

/**
 * Alocações do `PaymentReversed` a partir das linhas estornadas (estorno e cancelamento de contrato, ADR-0025):
 * `allocations` só com dinheiro de parcela (somam `amountCents` com o reforço, RFC-006), o reforço em
 * `prepaymentPrincipalCents` e o desconto em `discountAllocations` (RFC-007 §3.4).
 */
export function reversedAllocationsPayload(marked: readonly ReversedAllocation[], discountCents: number) {
  const prepaymentPrincipalCents = marked
    .filter((item) => item.installmentId === null)
    .reduce((sum, item) => sum + item.principalCents, 0);
  return {
    allocations: marked.flatMap((item) =>
      item.kind === "PAYMENT" && item.installmentId !== null
        ? [
            {
              installmentId: item.installmentId,
              lateChargesCents: item.lateChargesCents,
              interestCents: item.interestCents,
              principalCents: item.principalCents,
            },
          ]
        : [],
    ),
    ...(prepaymentPrincipalCents === 0 ? {} : { prepaymentPrincipalCents }),
    ...(discountCents === 0
      ? {}
      : {
          discountCents,
          discountAllocations: marked.flatMap((item) =>
            item.kind === "DISCOUNT" && item.installmentId !== null
              ? [
                  {
                    installmentId: item.installmentId,
                    lateChargesCents: item.lateChargesCents,
                    interestCents: item.interestCents,
                  },
                ]
              : [],
          ),
        }),
  };
}

@Injectable()
export class PaymentsService {
  private readonly db: Database;

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db;
  }

  /** Prévia da alocação (RF-23); nunca grava. */
  allocationPreview(request: AllocationPreviewRequest): Promise<AllocationPreviewResponse> {
    return previewAllocation(this.db, request, todayInBrasilia(new Date()));
  }

  /**
   * Registra o pagamento em PENDING_REVIEW (RF-20, RN-R01): grava só o pagamento e a auditoria, sem alocação, evento
   * nem efeito no saldo. Valor, data e situação do contrato seguem a mesma regra da prévia. A mesma Idempotency-Key
   * devolve o pagamento já criado se o pedido for o mesmo e recusa com 409 IDEMPOTENCY_KEY_REUSED se for outro (E11 D8).
   */
  async create(
    request: CreatePaymentRequest,
    idempotencyKey: string | undefined,
    actor: RequestActor,
  ): Promise<PaymentResponse> {
    if (idempotencyKey !== undefined) {
      const existing = await findPaymentByIdempotencyKey(this.db, idempotencyKey);
      if (existing !== null) {
        assertSameRequest(existing, request);
        return this.respond(existing, []);
      }
    }
    const loan = await this.loanOf(request.loanId);
    if (!(await isActiveAccount(this.db, request.accountId))) {
      throw invalid("accountId", "Conta não encontrada ou inativa.");
    }
    const now = new Date();
    await previewAllocation(this.db, request, todayInBrasilia(now));
    const id = newId();
    const stored = await insertPaymentWithAudit(
      this.db,
      {
        id,
        loanId: loan.id,
        personId: loan.personId,
        accountId: request.accountId,
        paidAt: request.paidAt,
        amountCents: request.amountCents,
        method: request.method,
        kind: request.kind ?? "REGULAR",
        discountCents: request.discountCents ?? 0,
        discountReason: request.discountReason ?? null,
        channel: "ADMIN",
        status: "PENDING_REVIEW",
        isRecovery: loan.status === "WRITTEN_OFF",
        ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
        createdBy: actor.adminUserId,
      },
      (row) => auditOf(actor, row, now, "payment.registered", null),
      (tx) => loadLoanOrFail(tx, loan.id, true),
    );
    if (stored.id !== id) assertSameRequest(stored, request);
    return this.respond(stored, []);
  }

  /** Lista de pagamentos (RFC-004 §3) com o número do contrato e o nome da pessoa. */
  async list(query: PaymentListQuery): Promise<PaymentListResponse> {
    let personIds: readonly string[] = [];
    if (query.personName !== undefined) {
      personIds = await findPersonIdsByName(this.db, query.personName);
      if (personIds.length === 0) {
        return { items: [], nextCursor: null };
      }
    }
    const rows = await selectPaymentPage(this.db, {
      status: query.status ?? null,
      loanId: query.loanId ?? null,
      personIds,
      limit: query.limit,
      afterId: query.cursor === undefined ? null : decodeCursor(query.cursor),
    });
    const page = rows.slice(0, query.limit);
    const loanNumbers = await findLoanNumbers(this.db, [...new Set(page.map((row) => row.loanId))]);
    const personNames = await findPersonNames(this.db, [...new Set(page.map((row) => row.personId))]);
    const txids = await findTxidsByPaymentIds(
      this.db,
      page.map((row) => row.id),
    );
    // Havendo uma linha além da página, o cursor é o id do último item da página.
    const cursors = rows.length > query.limit ? page.slice(-1).map((row) => encodeCursor(row.id)) : [];
    return {
      items: page.map((row) => toListItem(row, loanNumbers, personNames, txids)),
      nextCursor: cursors[0] ?? null,
    };
  }

  /**
   * Confirma o pagamento (RF-21, E11 D4 a D10), em uma transação que trava o pagamento e depois o contrato:
   * recalcula a distribuição em `paidAt` com o estado de agora, grava a alocação, marca CONFIRMED, quita o
   * contrato ACTIVE que zerou e grava auditoria e eventos. Qualquer recusa desfaz tudo.
   */
  async confirm(id: string, expectedVersion: number | null, actor: RequestActor): Promise<PaymentResponse> {
    const now = new Date();
    const confirmed = await this.db.transaction(async (tx) => {
      const current = await lockPendingPayment(tx, id, expectedVersion);
      const locked = await loadLoanOrFail(tx, current.loanId, true);
      if (locked.status === "DRAFT") {
        throw new ProblemException("LOAN_NOT_ACTIVE", "O contrato ainda não foi ativado.");
      }
      // RFC-006 §3.4: grava as parcelas devidas antes de alocar (idempotente); o contrato segue travado.
      const written =
        locked.openEnded === null ? 0 : await ensureOpenEndedInstallments(tx, locked.id, isoDate(todayInBrasilia(now)));
      const loan = written === 0 ? locked : await loadLoanOrFail(tx, current.loanId, true);
      const preview = await previewForLoan(
        tx,
        loan,
        {
          loanId: loan.id,
          amountCents: current.amountCents,
          paidAt: current.paidAt,
          kind: paymentKindSchema.parse(current.kind),
          ...(current.discountCents > 0 ? { discountCents: current.discountCents } : {}),
        },
        todayInBrasilia(now),
      );
      const touched = new Map(preview.allocations.map((item) => [item.installmentNumber, item]));
      const parts = loan.installments.flatMap((installment) => {
        const item = touched.get(installment.number);
        return item === undefined ? [] : [{ installment, item }];
      });
      // ADR-0024: o desconto vira linhas `DISCOUNT`, ao lado das de dinheiro; principal sempre 0.
      const discountParts = loan.installments.flatMap((installment) => {
        const item = preview.discountAllocations.find((entry) => entry.installmentNumber === installment.number);
        return item === undefined ? [] : [{ installment, item }];
      });
      const stored = await markPaymentConfirmed(tx, id, {
        // RFC-006 §3.13: em juros mensais a ordem entre reforço e parcela vem de `clock_timestamp()` (mesma fonte
        // de `installments.created_at`), depois do bloqueio do contrato.
        confirmedAt: loan.openEnded === null ? now : sql`clock_timestamp()`,
        confirmedBy: actor.adminUserId,
        isRecovery: loan.status === "WRITTEN_OFF",
      });
      await insertAllocations(tx, [
        ...parts.map(({ installment, item }) => ({
          id: newId(),
          paymentId: id,
          loanId: loan.id,
          installmentId: installment.id,
          kind: "PAYMENT",
          lateChargesCents: item.lateChargesCents,
          interestCents: item.interestCents,
          principalCents: item.principalCents,
        })),
        // Abate do principal não parcelado: alocação sem parcela, só principal (RFC-006 §3.6).
        ...(preview.prepaymentPrincipalCents === 0
          ? []
          : [
              {
                id: newId(),
                paymentId: id,
                loanId: loan.id,
                installmentId: null,
                kind: "PAYMENT",
                lateChargesCents: 0,
                interestCents: 0,
                principalCents: preview.prepaymentPrincipalCents,
              },
            ]),
        ...discountParts.map(({ installment, item }) => ({
          id: newId(),
          paymentId: id,
          loanId: loan.id,
          installmentId: installment.id,
          kind: "DISCOUNT",
          lateChargesCents: item.lateChargesCents,
          interestCents: item.interestCents,
          principalCents: 0,
        })),
      ]);
      await recordAudit(tx, auditOf(actor, stored, now, "payment.confirmed", current));
      await writeOutboxEvent(
        tx,
        paymentConfirmedV1.parse({
          id: newId(),
          type: "PaymentConfirmed",
          version: 1,
          occurredAt: now.toISOString(),
          aggregateId: id,
          payload: {
            paymentId: id,
            loanId: loan.id,
            personId: stored.personId,
            accountId: stored.accountId,
            paidAt: stored.paidAt,
            amountCents: stored.amountCents,
            isRecovery: stored.isRecovery,
            allocations: parts.map(({ installment, item }) => ({
              installmentId: installment.id,
              lateChargesCents: item.lateChargesCents,
              interestCents: item.interestCents,
              principalCents: item.principalCents,
            })),
            ...(preview.prepaymentPrincipalCents === 0
              ? {}
              : { prepaymentPrincipalCents: preview.prepaymentPrincipalCents }),
            ...(discountParts.length === 0
              ? {}
              : {
                  discountCents: stored.discountCents,
                  discountAllocations: discountParts.map(({ installment, item }) => ({
                    installmentId: installment.id,
                    lateChargesCents: item.lateChargesCents,
                    interestCents: item.interestCents,
                  })),
                }),
          },
        }),
      );
      // Parcela só com desconto (sem dinheiro) também ficou paga (RFC-007 §3.4).
      const paidInstallments = loan.installments.filter((installment) => {
        const cash = touched.get(installment.number);
        return cash === undefined
          ? discountParts.some((part) => part.installment.id === installment.id)
          : cash.installmentStatusAfter === "PAID";
      });
      for (const installment of paidInstallments) {
        await writeOutboxEvent(
          tx,
          installmentPaidV1.parse({
            id: newId(),
            type: "InstallmentPaid",
            version: 1,
            occurredAt: now.toISOString(),
            aggregateId: installment.id,
            payload: {
              installmentId: installment.id,
              loanId: loan.id,
              paidAt: stored.paidAt,
              daysLate: Math.max(0, daysBetween(isoDate(installment.dueDate), isoDate(stored.paidAt))),
            },
          }),
        );
      }
      if (preview.paysOff) {
        await markLoanPaidOff(tx, {
          loanId: loan.id,
          personId: loan.personId,
          paidOffAt: stored.paidAt,
          at: now,
          actor,
        });
      }
      const allocations: PaymentAllocation[] = preview.allocations.map((item) => ({
        installmentNumber: item.installmentNumber,
        lateChargesCents: item.lateChargesCents,
        interestCents: item.interestCents,
        principalCents: item.principalCents,
      }));
      return { stored, allocations, prepaymentPrincipalCents: preview.prepaymentPrincipalCents };
    });
    return this.respond(confirmed.stored, confirmed.allocations, confirmed.prepaymentPrincipalCents);
  }

  /**
   * Rejeita o pagamento pendente (RF-20, E11 D12): trava o pagamento, confere PENDING_REVIEW e a versão, grava
   * REJECTED com o motivo e a auditoria `payment.rejected`. Sem alocação, evento nem efeito no contrato (RN-R01).
   */
  async reject(
    id: string,
    expectedVersion: number | null,
    request: RejectPaymentRequest,
    actor: RequestActor,
  ): Promise<PaymentResponse> {
    const now = new Date();
    const stored = await this.db.transaction(async (tx) => {
      const current = await lockPendingPayment(tx, id, expectedVersion);
      const rejected = await markPaymentRejected(tx, id, {
        rejectedAt: now,
        rejectedBy: actor.adminUserId,
        reason: request.reason,
      });
      await recordAudit(tx, auditOf(actor, rejected, now, "payment.rejected", current, { reason: request.reason }));
      return rejected;
    });
    return this.respond(stored, []);
  }

  /**
   * Estorna o pagamento confirmado (RF-22, E11 D3 e D10), em uma transação que trava o pagamento e depois o contrato:
   * bloqueia contrato RENEWED/RENEGOTIATED (RN-R11), marca as alocações e o pagamento (nada é apagado, RN-R07),
   * reabre o contrato PAID_OFF que voltou a ter principal ou juros em aberto (RN-R10) e grava auditoria e eventos.
   */
  async reverse(
    id: string,
    expectedVersion: number | null,
    request: ReversePaymentRequest,
    actor: RequestActor,
  ): Promise<PaymentResponse> {
    const now = new Date();
    const stored = await this.db.transaction(async (tx) => {
      const current = await lockConfirmedPayment(tx, id, expectedVersion);
      const loan = await loadLoanOrFail(tx, current.loanId, true);
      if (isReversalBlocked(loan.status)) {
        throw new ProblemException(
          "REVERSAL_BLOCKED_BY_SUCCESSOR",
          "O contrato foi renovado ou renegociado; o pagamento não pode ser estornado.",
          undefined,
          loan.successorLoanId ?? undefined,
        );
      }
      const marked = await markAllocationsReversed(tx, id, now);
      // RFC-006 §3.12: com parcela gravada depois do reforço, desfazê-lo mudaria juros já fixados.
      const prepaymentItems = marked.filter((item) => item.installmentId === null);
      const { confirmedAt } = current;
      if (
        prepaymentItems.length > 0 &&
        confirmedAt !== null &&
        loan.installments.some((installment) => installment.createdAt > confirmedAt)
      ) {
        throw new ProblemException(
          "REVERSAL_BLOCKED_BY_LATER_INSTALLMENT",
          "Já foi gravada uma parcela depois deste reforço; o pagamento não pode ser estornado.",
        );
      }
      const reversed = await markPaymentReversed(tx, id, {
        reversedAt: now,
        reversedBy: actor.adminUserId,
        reason: request.reason,
      });
      await recordAudit(tx, auditOf(actor, reversed, now, "payment.reversed", current, { reason: request.reason }));
      await writeOutboxEvent(
        tx,
        paymentReversedV1.parse({
          id: newId(),
          type: "PaymentReversed",
          version: 1,
          occurredAt: now.toISOString(),
          aggregateId: id,
          payload: {
            paymentId: id,
            loanId: loan.id,
            accountId: reversed.accountId,
            amountCents: reversed.amountCents,
            ...reversedAllocationsPayload(marked, reversed.discountCents),
            reason: request.reason,
          },
        }),
      );
      // ADR-0005: o saldo vem do cronograma menos as alocações que seguem confirmadas, não de um valor guardado.
      // Contrato e parcela voltam ao estado anterior ao pagamento: encargos devidos também reabrem.
      const outstanding = await totalOutstandingAfterReversal(tx, loan, todayInBrasilia(now));
      const reversedLateCharges = marked.reduce((sum, item) => sum + BigInt(item.lateChargesCents), 0n);
      if (reopensOnReversal(loan.status, outstanding, reversedLateCharges)) {
        await reopenLoan(tx, { loanId: loan.id, reason: request.reason, at: now, actor });
      }
      return reversed;
    });
    return this.respond(stored, []);
  }

  private loanOf(loanId: string): Promise<PaymentLoan> {
    return loadLoanOrFail(this.db, loanId, false);
  }

  private async respond(
    row: PaymentRow,
    allocations: readonly PaymentAllocation[],
    prepaymentPrincipalCents = 0,
  ): Promise<PaymentResponse> {
    const loan = await this.loanOf(row.loanId);
    const names = await findPersonNames(this.db, [row.personId]);
    const txids = await findTxidsByPaymentIds(this.db, [row.id]);
    return toPaymentResponse(row, loan, names, txids, allocations, prepaymentPrincipalCents);
  }
}
