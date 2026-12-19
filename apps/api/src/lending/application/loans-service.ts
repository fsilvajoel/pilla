import { isDeepStrictEqual } from "node:util";
import { Inject, Injectable } from "@nestjs/common";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  addDays,
  AllocationError,
  bps,
  cents,
  daysBetween,
  dueOpenEndedInstallments,
  generateSchedule,
  isoDate,
  type ScheduleInput,
} from "@pilla/finance";
import {
  loanActivatedV1,
  loanAmendedV1,
  loanAmendmentResponse,
  loanCancellationResponse,
  loanDisbursementReversedV1,
  loanRenegotiatedV1,
  loanRenewedV1,
  loanWrittenOffV1,
  type ActivateLoanRequest,
  type AmendLoanRequest,
  type CancelLoanRequest,
  type RenegotiateLoanRequest,
  type RenewLoanRequest,
  type CreateLoanRequest,
  frequencySchema,
  loanDetailResponse,
  loanListItemSchema,
  loanTypeSchema,
  payoffQuoteResponse,
  simulateLoanResponse,
  type SimulateLoanRequest,
  type SimulateLoanResponse,
  type DefaultTermsResponse,
  type LoanAmendmentResponse,
  type LoanCancellationResponse,
  type LoanDetailResponse,
  type LoanListResponse,
  type LoanStanding,
  type PayoffQuoteResponse,
  type PrepaymentQuoteResponse,
  type UpdateDefaultTermsRequest,
  type UpdateLoanRequest,
  type WriteOffLoanRequest,
} from "@pilla/schemas";
import { ProblemException } from "../../core/http/problem-exception";
import { amendedPricing, creationPricing, scheduledPricing, type LoanPricing } from "./loan-pricing";
import type { RequestActor } from "../../core/public/actor";
import { recordAudit, type AuditEntry } from "../../core/public/audit";
import { newId } from "../../core/public/ids";
import { DATABASE, type Database } from "../../db/database";
import { confirmedAllocationsByLoan, confirmedPrepaymentsByLoan } from "../../payments/public/confirmed-allocations";
import { loanPaymentActivity } from "../../payments/public/loan-payment-activity";
import { findPersonNames, personExists } from "../../people/public/person-lookup";
import { isActiveAccount } from "../../treasury/public/account-lookup";
import { findCurrentDefaultTerms, insertDefaultTerms } from "../infra/default-terms-repository";
import { selectInstallmentsByLoan, selectLoan, selectLoanPage } from "../infra/loan-queries";
import {
  loanRepository,
  type LoanAmendChanges,
  type LoanDraftChanges,
  type LoanStore,
  type NewInstallmentRow,
} from "../infra/loan-repository";
import type { DefaultTermsRow, InstallmentRow, LoanRow } from "../infra/schema";
import { amendBlockOf, type LoanAmendBlock } from "../domain/loan-amendment";
import { cancelBlockOf } from "../domain/loan-cancellation";
import { cancelLoanPayments, paymentsToCancel } from "../../payments/public/cancel-loan-payments";
import { ledgerEntriesOfLoan } from "../../treasury/public/loan-ledger-entries";
import { CANCEL_BLOCK_DETAIL } from "./cancel-messages";
import { AMEND_BLOCK_DETAIL } from "./amend-messages";
import {
  assertFixedCoversInterest,
  isOpenEnded,
  openEndedFactsOf,
  openEndedTermsOf,
  requireOpenEndedFields,
} from "./open-ended";
import { openEndedDetailOf, prepaymentQuoteOf } from "./open-ended-view";
import {
  createScheduledFields,
  scheduledFieldsOfRollover,
  scheduledTermsOfRollover,
  isScheduledPrepayment,
  scheduledChangesOf,
  scheduledLinesOf,
  scheduledTermsOfRequest,
  scheduledTermsOfRow,
  SCHEDULED_PREPAYMENT_TYPE,
} from "./scheduled-prepayment";
import { todayInBrasilia } from "./today";
import { assessLoan, quotePayoff, rolloverFigures, type LoanAssessment } from "./loan-assessment";

const NOT_FOUND_DETAIL = "Recurso não encontrado.";

/** Contrato como a API devolve nas rotas de rascunho. */
export type LoanDraftResponse = {
  id: string;
  loanNumber: string;
  personId: string;
  type: string;
  status: string;
  principalCents: number;
  monthlyInterestRateBps: number;
  installmentCount: number | null;
  fixedInstallmentCents?: number;
  interestBase?: string;
  scheduledPrepaymentCents?: number;
  prepaymentEveryPeriods?: number;
  prepaymentPositions?: number[];
  equivalentRateBps?: number;
  referenceRateBps?: number;
  frequency: { unit: string; interval: number };
  firstDueDate: string;
  contractedAt: string;
  accountId: string | null;
  lateFeeBps: number;
  lateInterestMonthlyBps: number;
  gracePeriodDays: number;
  roundingStepCents: number;
  internalNotes?: string;
  disbursedAt: string | null;
  version: number;
};

/** DRAFT criado por renovação ou renegociação: o rascunho comum mais a ligação com a origem (RN-C15, RN-C17). */
export type RolloverDraftResponse = LoanDraftResponse & {
  originLoanId: string;
  originType: string;
  capitalizedAmountCents: number;
};

type RolloverKind = "RENEWAL" | "RENEGOTIATION";
type RolloverRequest = RenewLoanRequest | RenegotiateLoanRequest;

/** Filtros e página de GET /loans (já validados na borda). */
export type LoanListParams = {
  personId: string | null;
  status: string | null;
  standing: LoanStanding | null;
  limit: number;
  cursor: string | null;
};

function decodeCursor(cursor: string): string {
  const loanNumber = Buffer.from(cursor, "base64").toString("utf8");
  if (!/^\d{4}-\d{4,}$/.test(loanNumber)) {
    throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
      { field: "cursor", message: "Cursor inválido." },
    ]);
  }
  return loanNumber;
}

export function personNameOf(names: Map<string, string>, personId: string): string {
  const name = names.get(personId);
  if (name === undefined) throw new ProblemException("INTERNAL_ERROR", "Pessoa do contrato não encontrada.");
  return name;
}

/** Aviso de RN-C11: contratos da pessoa já em andamento (só contagem; a situação em atraso vem na F05). */
export type CreateLoanResponse = LoanDraftResponse & { warning: { activeLoansCount: number } };

function toResponse(row: LoanRow): LoanDraftResponse {
  return {
    id: row.id,
    loanNumber: row.loanNumber,
    personId: row.personId,
    type: row.type,
    status: row.status,
    principalCents: row.principalCents,
    monthlyInterestRateBps: row.monthlyInterestRateBps,
    installmentCount: row.installmentCount,
    ...(row.fixedInstallmentCents === null ? {} : { fixedInstallmentCents: row.fixedInstallmentCents }),
    ...(row.interestBase === null ? {} : { interestBase: row.interestBase }),
    ...(row.scheduledPrepaymentCents === null ? {} : { scheduledPrepaymentCents: row.scheduledPrepaymentCents }),
    ...(row.prepaymentEveryPeriods === null ? {} : { prepaymentEveryPeriods: row.prepaymentEveryPeriods }),
    ...(row.prepaymentPositions === null ? {} : { prepaymentPositions: row.prepaymentPositions }),
    ...(row.equivalentRateBps === null ? {} : { equivalentRateBps: row.equivalentRateBps }),
    ...(row.referenceRateBps === null ? {} : { referenceRateBps: row.referenceRateBps }),
    frequency: { unit: row.frequencyUnit, interval: row.frequencyInterval },
    firstDueDate: row.firstDueDate,
    contractedAt: row.contractedAt,
    accountId: row.accountId,
    lateFeeBps: row.lateFeeBps,
    lateInterestMonthlyBps: row.lateInterestMonthlyBps,
    gracePeriodDays: row.gracePeriodDays,
    roundingStepCents: row.roundingStepCents,
    ...(row.internalNotes === null ? {} : { internalNotes: row.internalNotes }),
    disbursedAt: row.disbursedAt,
    version: row.version,
  };
}

function termsOf(row: DefaultTermsRow): DefaultTermsResponse {
  return {
    lateFeeBps: row.lateFeeBps,
    lateInterestMonthlyBps: row.lateInterestMonthlyBps,
    gracePeriodDays: row.gracePeriodDays,
    suggestedMonthlyRateBps: row.suggestedMonthlyRateBps,
    roundingStepCents: row.roundingStepCents,
  };
}

function auditEntry(
  actor: RequestActor,
  action: string,
  loanId: string,
  before: LoanRow | null,
  after: LoanRow,
  at: Date,
): AuditEntry {
  return {
    id: newId(),
    actorType: "ADMIN",
    actorId: actor.adminUserId,
    action,
    entityType: "loan",
    entityId: loanId,
    before: before === null ? null : toResponse(before),
    after: toResponse(after),
    at,
    ip: actor.ip,
  };
}

// SINGLE_PAYMENT tem exatamente uma parcela, conferido com o que fica no contrato depois da mudança.
function assertInstallmentCountFits(type: string, installmentCount: number | null): void {
  if (type === "SINGLE_PAYMENT" && installmentCount !== 1) {
    throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
      { field: "installmentCount", message: "SINGLE_PAYMENT has exactly one installment" },
    ]);
  }
}

/**
 * Condições de "Juros mensais com reforço" depois da edição (RFC-006 §3.1): mescla o pedido com o contrato, confere
 * os campos do tipo e a parcela fixa (RN-C21) e devolve o que gravar além do pedido (parcelas nulas, base e fixa).
 */
export function openEndedChangesOf(
  current: LoanRow,
  request: Pick<
    UpdateLoanRequest,
    | "type"
    | "principalCents"
    | "monthlyInterestRateBps"
    | "installmentCount"
    | "fixedInstallmentCents"
    | "interestBase"
    | "frequency"
    | "firstDueDate"
  >,
): LoanDraftChanges {
  const type = request.type ?? current.type;
  const invalid = (field: string, message: string): ProblemException =>
    new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [{ field, message }]);
  if (type === SCHEDULED_PREPAYMENT_TYPE) {
    // parcela fixa e demais campos são tratados em `scheduledChangesOf`; só solta a base de juros de INTEREST_ONLY
    return current.type === "INTEREST_ONLY" ? { interestBase: null } : {};
  }
  if (type !== "INTEREST_ONLY") {
    if (request.fixedInstallmentCents !== undefined)
      throw invalid("fixedInstallmentCents", "Só vale em juros mensais.");
    if (request.interestBase !== undefined) throw invalid("interestBase", "Só vale em juros mensais.");
    if ((request.installmentCount ?? current.installmentCount) === null) {
      throw invalid("installmentCount", "Informe o número de parcelas.");
    }
    return current.type === "INTEREST_ONLY" ? { fixedInstallmentCents: null, interestBase: null } : {};
  }
  const fixedInstallmentCents = request.fixedInstallmentCents ?? current.fixedInstallmentCents;
  const interestBase = request.interestBase ?? current.interestBase;
  if (fixedInstallmentCents === null) throw invalid("fixedInstallmentCents", "Informe a parcela fixa.");
  if (interestBase !== "CURRENT_BALANCE" && interestBase !== "BASE_DEBT") {
    throw invalid("interestBase", "Informe a base dos juros.");
  }
  if (request.installmentCount !== undefined) throw invalid("installmentCount", "Juros mensais não têm prazo.");
  assertFixedCoversInterest({
    principalCents: request.principalCents ?? current.principalCents,
    monthlyInterestRateBps: request.monthlyInterestRateBps ?? current.monthlyInterestRateBps,
    frequencyUnit: request.frequency?.unit ?? current.frequencyUnit,
    frequencyInterval: request.frequency?.interval ?? current.frequencyInterval,
    firstDueDate: request.firstDueDate ?? current.firstDueDate,
    roundingStepCents: current.roundingStepCents,
    fixedInstallmentCents,
    interestBase,
  });
  return { installmentCount: null, fixedInstallmentCents, interestBase };
}

/** Parcelas na ativação e na edição: só as já devidas em `today`; a 1ª em INTEREST_ONLY, o cronograma nas demais. */
function initialInstallments(loan: LoanRow, disbursedAt: string, today: string): NewInstallmentRow[] {
  if (isScheduledPrepayment(loan)) return scheduledInstallments(loan, disbursedAt);
  const schedule = isOpenEnded(loan)
    ? dueOpenEndedInstallments(openEndedTermsOf(loan, disbursedAt), openEndedFactsOf([], []), 0, isoDate(today))
    : generateSchedule(scheduleInputOf(loan, disbursedAt));
  return schedule.map((item) => ({
    id: newId(),
    loanId: loan.id,
    number: item.number,
    dueDate: item.dueDate,
    principalCents: Number(item.principal),
    interestCents: Number(item.interest),
    totalCents: Number(item.total),
  }));
}

/**
 * Parcelas de "parcela fixa + reforços programados" (RFC-009 §3.5): as N de uma vez, cada uma com o total do mês
 * (fixo + reforço), principal e juros por RN-CP03. O reforço fica só em `scheduledPrepaymentCents` (rastreio).
 */
function scheduledInstallments(loan: LoanRow, disbursedAt: string): NewInstallmentRow[] {
  const { lines } = scheduledLinesOf(scheduledTermsOfRow(loan), {
    firstDueDate: loan.firstDueDate,
    frequency: {
      unit: loan.frequencyUnit === "DAY" ? "DAY" : "MONTH",
      interval: loan.frequencyInterval,
    },
    disbursementDate: disbursedAt,
  });
  return lines.map((line) => ({
    id: newId(),
    loanId: loan.id,
    number: line.number,
    dueDate: line.dueDate,
    principalCents: line.principalCents,
    interestCents: line.interestCents,
    totalCents: line.totalCents,
    scheduledPrepaymentCents: line.prepaymentCents > 0 ? line.prepaymentCents : null,
  }));
}

/** Parcela como a auditoria da edição guarda (ADR-0022: o cronograma antigo só fica lá). */
type AuditedInstallment = Pick<
  NewInstallmentRow,
  "number" | "dueDate" | "principalCents" | "interestCents" | "totalCents"
>;

function auditedInstallments(rows: readonly AuditedInstallment[]): AuditedInstallment[] {
  return rows.map(({ number, dueDate, principalCents, interestCents, totalCents }) => ({
    number,
    dueDate,
    principalCents,
    interestCents,
    totalCents,
  }));
}

// Lê o que decide a edição de contrato ativo (ADR-0022); `tx` é a transação que travou o contrato, quando houver.
async function amendBlockFor(
  store: Pick<LoanStore, "countSuccessors">,
  tx: PgDatabase<PgQueryResultHKT>,
  loan: LoanRow,
): Promise<LoanAmendBlock | null> {
  const activity = await loanPaymentActivity(tx, loan.id);
  return amendBlockOf({
    status: loan.status,
    originLoanId: loan.originLoanId,
    successorCount: await store.countSuccessors(loan.id),
    ...activity,
  });
}

// Taxa, parcela e periodicidade têm regra própria em `changesOf` (preço junto, nunca um sem o outro).
const PRICING_KEYS = ["monthlyInterestRateBps", "installmentAmountCents", "frequency"];

function changesOf(request: UpdateLoanRequest, current: LoanRow): LoanDraftChanges {
  const { frequency } = request;
  const scheduledType = (request.type ?? current.type) === SCHEDULED_PREPAYMENT_TYPE;
  const defined = Object.fromEntries(
    Object.entries(request).filter(([key, value]) => value !== undefined && !PRICING_KEYS.includes(key)),
  );
  return {
    ...defined,
    ...(frequency === undefined ? {} : { frequencyUnit: frequency.unit, frequencyInterval: frequency.interval }),
    // o preço da modalidade com reforços programados vem de `scheduledChangesOf` (taxa equivalente)
    ...(scheduledType
      ? {}
      : amendedPricing(
          {
            type: current.type,
            principalCents: current.principalCents,
            installmentCount: current.installmentCount,
            frequency: frequencySchema.parse({ unit: current.frequencyUnit, interval: current.frequencyInterval }),
            monthlyInterestRateBps: current.monthlyInterestRateBps,
            installmentAmountCents: current.installmentAmountCents,
          },
          request,
        )),
  };
}

// Criar, editar e cancelar rascunho de contrato; ler as condições padrão (E10-F03).
@Injectable()
export class LoansService {
  private readonly db: Database;

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db;
  }

  async create(request: CreateLoanRequest, actor: RequestActor): Promise<CreateLoanResponse> {
    if (!(await personExists(this.db, request.personId))) {
      throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
        { field: "personId", message: "Pessoa não encontrada." },
      ]);
    }
    const terms = await findCurrentDefaultTerms(this.db);
    if (terms === null) throw new ProblemException("INTERNAL_ERROR", "Condições padrão não cadastradas.");
    const now = new Date();
    const today = todayInBrasilia(now);
    const scheduled = request.type === SCHEDULED_PREPAYMENT_TYPE ? scheduledTermsOfRequest(request) : undefined;
    const pricing = creationPricing({ ...request, installmentCount: request.installmentCount ?? null, scheduled });
    const openEndedFields =
      scheduled === undefined
        ? createOpenEndedFields(request, pricing.monthlyInterestRateBps, terms.roundingStepCents)
        : createScheduledFields(request, scheduled);
    return loanRepository(this.db).inTransaction(async (store) => {
      const loanNumber = await store.nextLoanNumber(Number(today.slice(0, 4)));
      const row = await store.insert({
        id: newId(),
        loanNumber,
        personId: request.personId,
        type: request.type,
        status: "DRAFT",
        principalCents: request.principalCents,
        ...pricing,
        installmentCount: request.installmentCount ?? null,
        ...openEndedFields,
        frequencyUnit: request.frequency.unit,
        frequencyInterval: request.frequency.interval,
        firstDueDate: request.firstDueDate,
        contractedAt: today,
        lateFeeBps: request.lateFeeBps,
        lateInterestMonthlyBps: request.lateInterestMonthlyBps,
        gracePeriodDays: request.gracePeriodDays,
        roundingStepCents: terms.roundingStepCents,
        ...(request.internalNotes === undefined ? {} : { internalNotes: request.internalNotes }),
      });
      await store.audit(auditEntry(actor, "loan.created", row.id, null, row, now));
      const activeLoansCount = await store.countActiveByPerson(request.personId);
      return { ...toResponse(row), warning: { activeLoansCount } };
    });
  }

  async update(
    id: string,
    expectedVersion: number | null,
    request: UpdateLoanRequest,
    actor: RequestActor,
  ): Promise<LoanDraftResponse> {
    return this.inDraft(actor, id, expectedVersion, "loan.updated", async (store, current) => {
      assertInstallmentCountFits(request.type ?? current.type, request.installmentCount ?? current.installmentCount);
      return store.updateDraft(id, {
        ...changesOf(request, current),
        ...scheduledChangesOf(current, request),
        ...openEndedChangesOf(current, request),
      });
    });
  }

  // Edição de contrato ativo (ADR-0022): só sem pagamento, sem cobrança Pix e fora de renovação ou
  // renegociação. Com o contrato travado: refaz as parcelas, grava a auditoria com antes e depois (inclusive o
  // cronograma) e, no outbox, o estorno do desembolso antigo e o desembolso novo para o Caixa (treasury).
  async amend(
    id: string,
    expectedVersion: number | null,
    request: AmendLoanRequest,
    actor: RequestActor,
  ): Promise<LoanDraftResponse> {
    if (request.personId !== undefined && !(await personExists(this.db, request.personId))) {
      throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
        { field: "personId", message: "Pessoa não encontrada." },
      ]);
    }
    if (request.accountId !== undefined && !(await isActiveAccount(this.db, request.accountId))) {
      throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
        { field: "accountId", message: "Conta não encontrada ou inativa." },
      ]);
    }
    return loanRepository(this.db).inTransaction(async (store, tx) => {
      const current = await store.findForUpdate(id);
      if (current === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
      if (expectedVersion === null || expectedVersion !== current.version) {
        throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");
      }
      // Depois da trava: quem registra pagamento trava o mesmo contrato, então o pagamento ou já aparece aqui ou
      // só entra depois da edição (ADR-0022).
      const block = await amendBlockFor(store, tx, current);
      if (block !== null) throw new ProblemException("LOAN_NOT_EDITABLE", AMEND_BLOCK_DETAIL[block]);
      // RN-CP07 (RFC-009 §3.5): contrato com reforços programados ativo não se edita; renegocia-se.
      if (isScheduledPrepayment(current) || request.type === SCHEDULED_PREPAYMENT_TYPE) {
        throw new ProblemException(
          "LOAN_NOT_EDITABLE",
          "Contrato com reforços programados não pode ser editado depois de ativo. Renegocie o contrato.",
        );
      }
      const { personId, disbursedAt, accountId, ...terms } = request;
      assertInstallmentCountFits(terms.type ?? current.type, terms.installmentCount ?? current.installmentCount);
      const changes: LoanAmendChanges = {
        ...changesOf(terms, current),
        ...openEndedChangesOf(current, terms),
        ...(personId === undefined ? {} : { personId }),
        ...(disbursedAt === undefined ? {} : { disbursedAt }),
        ...(accountId === undefined ? {} : { accountId }),
      };
      const previousInstallments = await store.installmentsOf(id);
      const amended = await store.amend(id, changes);
      // ACTIVE sempre tem desembolso e conta (CHECK loans_disbursed_at_check e loans_account_id_check).
      const disbursed = String(amended.disbursedAt);
      if (amended.firstDueDate <= disbursed) {
        throw new ProblemException(
          "FIRST_DUE_DATE_BEFORE_DISBURSEMENT",
          "O primeiro vencimento deve ser posterior ao desembolso.",
        );
      }
      const now = new Date();
      const schedule = initialInstallments(amended, disbursed, todayInBrasilia(now));
      await store.replaceInstallments(id, schedule);
      await store.audit({
        ...auditEntry(actor, "loan.amended", id, current, amended, now),
        before: { ...toResponse(current), installments: auditedInstallments(previousInstallments) },
        after: { ...toResponse(amended), installments: auditedInstallments(schedule) },
      });
      const envelope = { version: 1, occurredAt: now.toISOString(), aggregateId: id } as const;
      await store.outbox(
        loanDisbursementReversedV1.parse({
          ...envelope,
          id: newId(),
          type: "LoanDisbursementReversed",
          payload: {
            loanId: id,
            accountId: current.accountId,
            principalCents: current.principalCents,
            reversedAt: todayInBrasilia(now),
          },
        }),
      );
      await store.outbox(
        loanAmendedV1.parse({
          ...envelope,
          id: newId(),
          type: "LoanAmended",
          payload: {
            loanId: id,
            personId: amended.personId,
            accountId: amended.accountId,
            principalCents: amended.principalCents,
            disbursedAt: disbursed,
          },
        }),
      );
      return toResponse(amended);
    });
  }

  /** Se o contrato pode ser editado e, se não, por quê (ADR-0022); a tela usa para mostrar ou não o "Editar". */
  async amendment(id: string): Promise<LoanAmendmentResponse> {
    const loan = await this.requireLoan(id);
    const block = await loanRepository(this.db).inTransaction((store, tx) => amendBlockFor(store, tx, loan));
    return loanAmendmentResponse.parse({
      allowed: block === null,
      block,
      detail: block === null ? null : AMEND_BLOCK_DETAIL[block],
      accountId: loan.accountId,
    });
  }

  async cancel(id: string, expectedVersion: number | null, actor: RequestActor): Promise<LoanDraftResponse> {
    return this.inDraft(actor, id, expectedVersion, "loan.cancelled", (store) => store.cancel(id));
  }

  /**
   * Cancela contrato ativo ou quitado lançado por engano (ADR-0025), numa única transação com o contrato travado:
   * estorna os pagamentos, devolve o desembolso ao Caixa (mesmo evento da edição, ADR-0022) e marca CANCELLED com o
   * motivo. Nada é apagado. Cancelar de novo recusa com 422, sem outro estorno.
   */
  async cancelContract(
    id: string,
    expectedVersion: number | null,
    request: CancelLoanRequest,
    actor: RequestActor,
  ): Promise<LoanDraftResponse> {
    return loanRepository(this.db).inTransaction(async (store, tx) => {
      const current = await store.findForUpdate(id);
      if (current === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
      if (expectedVersion === null || expectedVersion !== current.version) {
        throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");
      }
      const block = cancelBlockOf({
        status: current.status,
        originLoanId: current.originLoanId,
        successorCount: await store.countSuccessors(id),
      });
      if (block !== null) throw new ProblemException("LOAN_NOT_CANCELLABLE", CANCEL_BLOCK_DETAIL[block]);
      const now = new Date();
      await cancelLoanPayments(tx, { loanId: id, reason: request.reason, actor, now });
      const cancelled = await store.cancelContract(id, request.reason);
      await store.audit({
        ...auditEntry(actor, "loan.cancelled_contract", id, current, cancelled, now),
        after: { ...toResponse(cancelled), reason: request.reason },
      });
      await store.outbox(
        loanDisbursementReversedV1.parse({
          id: newId(),
          type: "LoanDisbursementReversed",
          version: 1,
          occurredAt: now.toISOString(),
          aggregateId: id,
          payload: {
            loanId: id,
            accountId: current.accountId,
            principalCents: current.principalCents,
            reversedAt: todayInBrasilia(now),
          },
        }),
      );
      return toResponse(cancelled);
    });
  }

  /** Se o contrato pode ser cancelado e o que será estornado: pagamentos, lançamentos do Caixa e desembolso (ADR-0025). */
  async cancellation(id: string): Promise<LoanCancellationResponse> {
    const loan = await this.requireLoan(id);
    const block = cancelBlockOf({
      status: loan.status,
      originLoanId: loan.originLoanId,
      successorCount: await loanRepository(this.db).inTransaction((store) => store.countSuccessors(id)),
    });
    if (block !== null) {
      return loanCancellationResponse.parse({
        allowed: false,
        block,
        detail: CANCEL_BLOCK_DETAIL[block],
        payments: [],
        ledgerEntries: [],
        disbursement: null,
      });
    }
    const toReverse = await paymentsToCancel(this.db, id);
    const confirmed = toReverse.filter((payment) => payment.status === "CONFIRMED").map((payment) => payment.id);
    return loanCancellationResponse.parse({
      allowed: true,
      block: null,
      detail: null,
      payments: toReverse,
      ledgerEntries: await ledgerEntriesOfLoan(this.db, id, confirmed),
      disbursement: { accountId: loan.accountId, principalCents: loan.principalCents },
    });
  }

  // Ativa o DRAFT (E10-F04): parcelas pelo @pilla/finance, evento no outbox e, em renovação ou renegociação,
  // a origem passa a RENEWED/RENEGOTIATED na mesma transação (D8).
  async activate(
    id: string,
    expectedVersion: number | null,
    request: ActivateLoanRequest,
    actor: RequestActor,
  ): Promise<LoanDraftResponse> {
    if (request.accountId !== undefined && !(await isActiveAccount(this.db, request.accountId))) {
      throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
        { field: "accountId", message: "Conta não encontrada ou inativa." },
      ]);
    }
    return loanRepository(this.db).inTransaction(async (store) => {
      const current = await store.findForUpdate(id);
      if (current === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
      if (expectedVersion === null || expectedVersion !== current.version) {
        throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");
      }
      if (current.status !== "DRAFT") {
        throw new ProblemException("LOAN_NOT_EDITABLE", "Só contrato em rascunho pode ser ativado.");
      }
      if (current.firstDueDate <= request.disbursedAt) {
        throw new ProblemException(
          "FIRST_DUE_DATE_BEFORE_DISBURSEMENT",
          "O primeiro vencimento deve ser posterior ao desembolso.",
        );
      }
      const origin = current.originLoanId === null ? null : await store.findForUpdate(current.originLoanId);
      if (current.originLoanId !== null && (origin === null || origin.status !== "ACTIVE")) {
        throw new ProblemException("LOAN_NOT_ACTIVE", "O contrato de origem não está mais ativo.");
      }
      // DEC-E10-01: sem conta no pedido, renovação e renegociação herdam a da origem.
      const accountId = request.accountId ?? origin?.accountId ?? null;
      if (accountId === null) {
        throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
          { field: "accountId", message: "Informe a conta de desembolso." },
        ]);
      }
      const now = new Date();
      const schedule = initialInstallments(current, request.disbursedAt, todayInBrasilia(now));
      const activated = await store.activate(id, request.disbursedAt, accountId);
      if (schedule.length > 0) await store.insertInstallments(schedule);
      await store.audit(auditEntry(actor, "loan.activated", id, current, activated, now));
      await store.outbox(
        loanActivatedV1.parse({
          id: newId(),
          type: "LoanActivated",
          version: 1,
          occurredAt: now.toISOString(),
          aggregateId: id,
          payload: {
            loanId: id,
            personId: activated.personId,
            accountId,
            principalCents: activated.principalCents,
            disbursedAt: request.disbursedAt,
            ...(activated.originLoanId === null || activated.originType === null
              ? {}
              : { originLoanId: activated.originLoanId, originType: activated.originType }),
          },
        }),
      );
      if (origin !== null) await settleOrigin(actor, store, origin, activated, now);
      return toResponse(activated);
    });
  }

  // Renovar (E10-F06): só com juros e encargos vencidos pagos; o novo DRAFT leva o principal em aberto (RN-C14, RN-C15).
  async renew(id: string, request: RenewLoanRequest, actor: RequestActor): Promise<RolloverDraftResponse> {
    return this.draftFromOrigin(actor, id, request, "RENEWAL");
  }

  // Renegociar (E10-F06): o novo DRAFT leva o saldo devedor; o que excede o principal é capitalizado (RN-C17).
  async renegotiate(id: string, request: RenegotiateLoanRequest, actor: RequestActor): Promise<RolloverDraftResponse> {
    return this.draftFromOrigin(actor, id, request, "RENEGOTIATION");
  }

  // Baixa como perda (E10-F07, RN-C19): ACTIVE vira WRITTEN_OFF com o motivo; o evento leva o principal em aberto.
  // Sem movimentação de dinheiro; o efeito contábil é do consumidor (E12).
  async writeOff(
    id: string,
    expectedVersion: number | null,
    request: WriteOffLoanRequest,
    actor: RequestActor,
  ): Promise<LoanDraftResponse> {
    // Leituras fora da transação (o PGlite tem uma só conexão); a trava e as conferências ficam dentro.
    const installments = await this.installmentsOf(id);
    const allocations = await confirmedAllocationsByLoan(this.db, id);
    const prepayments = await confirmedPrepaymentsByLoan(this.db, id);
    return loanRepository(this.db).inTransaction(async (store) => {
      const current = await store.findForUpdate(id);
      if (current === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
      if (expectedVersion === null || expectedVersion !== current.version) {
        throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");
      }
      if (current.status !== "ACTIVE") {
        throw new ProblemException("LOAN_NOT_ACTIVE", "Só contrato ativo pode ser baixado como perda.");
      }
      const now = new Date();
      const figures = rolloverFigures(current, installments, allocations, isoDate(todayInBrasilia(now)), prepayments);
      const written = await store.writeOff(id, request.reason);
      await store.audit(auditEntry(actor, "loan.written_off", id, current, written, now));
      await store.outbox(
        loanWrittenOffV1.parse({
          id: newId(),
          type: "LoanWrittenOff",
          version: 1,
          occurredAt: now.toISOString(),
          aggregateId: id,
          payload: { loanId: id, outstandingPrincipalCents: figures.openPrincipalCents, reason: request.reason },
        }),
      );
      return toResponse(written);
    });
  }

  async getDefaultTerms(): Promise<DefaultTermsResponse> {
    const row = await findCurrentDefaultTerms(this.db);
    if (row === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
    return termsOf(row);
  }

  // Nova vigência (RF-40, ADR-0006): insere linha, nunca altera; igual ao vigente não grava nada.
  async updateDefaultTerms(request: UpdateDefaultTermsRequest, actor: RequestActor): Promise<DefaultTermsResponse> {
    return this.db.transaction(async (tx) => {
      const current = await findCurrentDefaultTerms(tx);
      if (current === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
      const before = termsOf(current);
      if (isDeepStrictEqual(before, request)) return before;
      const now = new Date();
      const insertedId = newId();
      await insertDefaultTerms(tx, {
        id: insertedId,
        ...request,
        effectiveFrom: now,
        createdBy: actor.adminUserId,
      });
      await recordAudit(tx, {
        id: newId(),
        actorType: "ADMIN",
        actorId: actor.adminUserId,
        action: "default_terms.updated",
        entityType: "default_terms",
        entityId: insertedId,
        before,
        after: request,
        at: now,
        ip: actor.ip,
      });
      return request;
    });
  }

  // Lista (E10-F05): filtros de pessoa e status no banco; a situação (standing) é calculada, então a página
  // é montada lendo lotes até juntar `limit + 1` contratos que passam no filtro.
  async list(params: LoanListParams): Promise<LoanListResponse> {
    const today = isoDate(todayInBrasilia(new Date()));
    const matches: { loan: LoanRow; assessment: LoanAssessment }[] = [];
    let after = params.cursor === null ? null : decodeCursor(params.cursor);
    let exhausted = false;
    while (!exhausted && matches.length <= params.limit) {
      const batch = await selectLoanPage(this.db, {
        personId: params.personId,
        status: params.status,
        after,
        take: params.limit + 1,
      });
      exhausted = batch.length <= params.limit;
      const installmentsByLoan = await selectInstallmentsByLoan(
        this.db,
        batch.filter((loan) => loan.status === "ACTIVE").map((loan) => loan.id),
      );
      for (const loan of batch) {
        after = loan.loanNumber;
        const allocations = loan.status === "ACTIVE" ? await confirmedAllocationsByLoan(this.db, loan.id) : [];
        const prepayments =
          loan.status === "ACTIVE" && isOpenEnded(loan) ? await confirmedPrepaymentsByLoan(this.db, loan.id) : [];
        const assessment = assessLoan(loan, installmentsByLoan.get(loan.id) ?? [], allocations, today, prepayments);
        if (params.standing === null || assessment.standing === params.standing) matches.push({ loan, assessment });
      }
    }
    const page = matches.slice(0, params.limit);
    const names = await findPersonNames(this.db, [...new Set(page.map(({ loan }) => loan.personId))]);
    const last = page[page.length - 1];
    return {
      items: page.map(({ loan, assessment }) =>
        loanListItemSchema.parse({
          id: loan.id,
          loanNumber: loan.loanNumber,
          personName: personNameOf(names, loan.personId),
          type: loan.type,
          principalCents: loan.principalCents,
          outstandingCents: assessment.outstandingCents,
          status: loan.status,
          standing: assessment.standing,
          nextDueDate: assessment.nextDueDate,
        }),
      ),
      // `matches` passa de `limit` só quando há página seguinte, e então `page` não é vazia (limit >= 1).
      nextCursor:
        matches.length > params.limit ? Buffer.from(String(last?.loan.loanNumber), "utf8").toString("base64") : null,
    };
  }

  /**
   * POST /loans/simulate (RFC-009 §3.5): calcula sem gravar. Por ora só a modalidade com reforços programados é
   * simulada no servidor; as demais são prévia do navegador (RFC-008).
   */
  simulate(request: SimulateLoanRequest): SimulateLoanResponse {
    if (request.type !== SCHEDULED_PREPAYMENT_TYPE) {
      throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
        { field: "type", message: "Simulação no servidor só existe para parcelado com reforços programados." },
      ]);
    }
    const terms = scheduledTermsOfRequest(request);
    const { lines, schedule } = scheduledLinesOf(terms, {
      firstDueDate: request.firstDueDate,
      frequency: request.frequency,
      // sem desembolso na simulação: o dia anterior ao 1º vencimento satisfaz a regra "vencimento depois do desembolso",
      // que só vale de verdade na ativação (e deixa a simulação independente da data de hoje)
      disbursementDate: addDays(isoDate(request.firstDueDate), -1),
    });
    const totalCents = lines.reduce((sum, line) => sum + line.totalCents, 0);
    const interestTotalCents = Number(schedule.interestTotalCents);
    return simulateLoanResponse.parse({
      interestCents: interestTotalCents,
      totalCents,
      installmentAmountCents: terms.fixedInstallmentCents,
      periodRateBps: Number(schedule.equivalentRateBps),
      schedule: lines.map((line) => ({
        number: line.number,
        dueDate: line.dueDate,
        principalCents: line.principalCents,
        interestCents: line.interestCents,
        totalCents: line.totalCents,
      })),
      openEnded: null,
      scheduledPrepayment: {
        lines,
        interestTotalCents,
        equivalentRateBps: Number(schedule.equivalentRateBps),
        totalCents,
      },
    });
  }

  async detail(id: string): Promise<LoanDetailResponse> {
    const loan = await this.requireLoan(id);
    const installments = await this.installmentsOf(id);
    const allocations = await confirmedAllocationsByLoan(this.db, id);
    const prepayments = await confirmedPrepaymentsByLoan(this.db, id);
    const assessment = assessLoan(loan, installments, allocations, isoDate(todayInBrasilia(new Date())), prepayments);
    const names = await findPersonNames(this.db, [loan.personId]);
    return loanDetailResponse.parse({
      id: loan.id,
      loanNumber: loan.loanNumber,
      personId: loan.personId,
      personName: personNameOf(names, loan.personId),
      originLoanId: loan.originLoanId,
      type: loanTypeSchema.parse(loan.type),
      status: loan.status,
      version: loan.version,
      standing: assessment.standing,
      principalCents: loan.principalCents,
      monthlyInterestRateBps: loan.monthlyInterestRateBps,
      installmentAmountCents: loan.installmentAmountCents,
      installmentCount: loan.installmentCount,
      fixedInstallmentCents: loan.fixedInstallmentCents,
      interestBase: loan.interestBase,
      scheduledPrepaymentCents: loan.scheduledPrepaymentCents,
      prepaymentEveryPeriods: loan.prepaymentEveryPeriods,
      prepaymentPositions: loan.prepaymentPositions,
      equivalentRateBps: loan.equivalentRateBps,
      referenceRateBps: loan.referenceRateBps,
      frequency: frequencySchema.parse({ unit: loan.frequencyUnit, interval: loan.frequencyInterval }),
      firstDueDate: loan.firstDueDate,
      contractedAt: loan.contractedAt,
      disbursedAt: loan.disbursedAt,
      lateFeeBps: loan.lateFeeBps,
      lateInterestMonthlyBps: loan.lateInterestMonthlyBps,
      gracePeriodDays: loan.gracePeriodDays,
      roundingStepCents: loan.roundingStepCents,
      totalCents: assessment.totalCents,
      interestCents: assessment.interestCents,
      paidCents: assessment.paidCents,
      discountCents: assessment.discountCents,
      outstandingCents: assessment.outstandingCents,
      installments: assessment.installments,
      openEnded:
        isOpenEnded(loan) && loan.status === "ACTIVE"
          ? openEndedDetailOf({ loan, rows: installments, allocations, prepayments })
          : null,
    });
  }

  /** Simula o reforço em `date` sem gravar nada (RFC-006 §3.10, RF-26). */
  async prepaymentQuote(id: string, amountCents: number, date: string | undefined): Promise<PrepaymentQuoteResponse> {
    const loan = await this.requireLoan(id);
    if (loan.status !== "ACTIVE") {
      throw new ProblemException("LOAN_NOT_ACTIVE", "Só contrato ativo tem simulação de reforço.");
    }
    if (!isOpenEnded(loan)) {
      throw new ProblemException("PREPAYMENT_NOT_ALLOWED", "Reforço só existe em juros mensais.");
    }
    const day = date ?? todayInBrasilia(new Date());
    if (daysBetween(isoDate(String(loan.disbursedAt)), isoDate(day)) < 0) {
      throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
        { field: "date", message: "A data não pode ser anterior ao desembolso." },
      ]);
    }
    const state = {
      loan,
      rows: await this.installmentsOf(id),
      allocations: await confirmedAllocationsByLoan(this.db, id),
      prepayments: await confirmedPrepaymentsByLoan(this.db, id),
    };
    try {
      return prepaymentQuoteOf(state, amountCents, isoDate(day));
    } catch (error) {
      if (error instanceof AllocationError && error.code === "PAYMENT_EXCEEDS_BALANCE") {
        throw new ProblemException("PAYMENT_EXCEEDS_BALANCE", "O valor passa do saldo do contrato.");
      }
      throw error;
    }
  }

  async payoffQuote(id: string, date: string): Promise<PayoffQuoteResponse> {
    const loan = await this.requireLoan(id);
    if (loan.status !== "ACTIVE") {
      throw new ProblemException("LOAN_NOT_ACTIVE", "Só contrato ativo tem cotação de quitação.");
    }
    // ACTIVE sempre tem desembolso (CHECK loans_disbursed_at_check); String(null) não é data e vira erro 500.
    if (daysBetween(isoDate(String(loan.disbursedAt)), isoDate(date)) < 0) {
      throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
        { field: "date", message: "A data não pode ser anterior ao desembolso." },
      ]);
    }
    const installments = await this.installmentsOf(id);
    const allocations = await confirmedAllocationsByLoan(this.db, id);
    const prepayments = await confirmedPrepaymentsByLoan(this.db, id);
    return payoffQuoteResponse.parse({
      date,
      ...quotePayoff(loan, installments, allocations, isoDate(date), prepayments),
    });
  }

  // A origem só muda de status na ativação do novo contrato (D8); aqui nada é gravado nela, no ledger nem no outbox.
  private async draftFromOrigin(
    actor: RequestActor,
    id: string,
    request: RolloverRequest,
    kind: RolloverKind,
  ): Promise<RolloverDraftResponse> {
    const origin = await this.requireLoan(id);
    if (origin.status !== "ACTIVE") {
      throw new ProblemException("LOAN_NOT_ACTIVE", "Só contrato ativo pode ser renovado ou renegociado.");
    }
    // RN-C27: juros mensais não se renova (não há parcela para trocar), só se renegocia.
    if (kind === "RENEWAL" && isOpenEnded(origin)) {
      throw new ProblemException("RENEWAL_NOT_ALLOWED_FOR_TYPE", "Juros mensais não podem ser renovados; renegocie.");
    }
    const now = new Date();
    const today = todayInBrasilia(now);
    const figures = rolloverFigures(
      origin,
      await this.installmentsOf(id),
      await confirmedAllocationsByLoan(this.db, id),
      isoDate(today),
      await confirmedPrepaymentsByLoan(this.db, id),
    );
    if (kind === "RENEWAL" && figures.overdueInterestCents + figures.lateChargesCents > 0) {
      throw new ProblemException(
        "RENEWAL_REQUIRES_INTEREST_PAID",
        "Há juros ou encargos vencidos em aberto; pague-os ou renegocie.",
      );
    }
    // RFC-006 §3.8: a renegociação aceita `type`; sem ele, juros mensais continua juros mensais e o resto segue a regra antiga.
    const requested = "type" in request ? request.type : undefined;
    const type =
      requested ??
      (isOpenEnded(origin) ? "INTEREST_ONLY" : origin.type === "SINGLE_PAYMENT" ? "SINGLE_PAYMENT" : "INSTALLMENT");
    const rolloverTerms = {
      monthlyInterestRateBps: request.monthlyInterestRateBps ?? origin.monthlyInterestRateBps,
      frequencyUnit: request.frequency?.unit ?? origin.frequencyUnit,
      frequencyInterval: request.frequency?.interval ?? origin.frequencyInterval,
      principalCents: kind === "RENEWAL" ? figures.openPrincipalCents : figures.balanceCents,
    };
    let openEndedFields: LoanDraftChanges = { installmentCount: null };
    let scheduledPricingFields: Partial<LoanPricing> = {};
    if (type === SCHEDULED_PREPAYMENT_TYPE) {
      // RFC-009 §3.8: o principal é o saldo da origem; reforços ainda não vencidos já estão nas parcelas gravadas
      const scheduled = scheduledTermsOfRollover(request, rolloverTerms.principalCents);
      scheduledPricingFields = scheduledPricing(scheduled);
      openEndedFields = {
        installmentCount: scheduled.installmentCount,
        ...scheduledFieldsOfRollover(request, scheduled),
      };
    } else if (type === "INTEREST_ONLY") {
      const { fixedInstallmentCents, interestBase } = requireOpenEndedFields(
        ("fixedInstallmentCents" in request ? request.fixedInstallmentCents : undefined) ??
          origin.fixedInstallmentCents,
        ("interestBase" in request ? request.interestBase : undefined) ?? origin.interestBase,
      );
      assertFixedCoversInterest({
        ...rolloverTerms,
        firstDueDate: request.firstDueDate,
        roundingStepCents: origin.roundingStepCents,
        fixedInstallmentCents,
        interestBase,
      });
      openEndedFields = { installmentCount: null, fixedInstallmentCents, interestBase };
    } else {
      const installmentCount = request.installmentCount ?? origin.installmentCount;
      if (installmentCount === null || (type === "SINGLE_PAYMENT" && installmentCount !== 1)) {
        throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
          { field: "installmentCount", message: "Informe um número de parcelas válido para o tipo do contrato." },
        ]);
      }
      openEndedFields = { installmentCount };
    }
    const renewal = kind === "RENEWAL";
    return loanRepository(this.db).inTransaction(async (store) => {
      const row = await store.insert({
        id: newId(),
        loanNumber: await store.nextLoanNumber(Number(today.slice(0, 4))),
        personId: origin.personId,
        type,
        status: "DRAFT",
        principalCents: rolloverTerms.principalCents,
        monthlyInterestRateBps: rolloverTerms.monthlyInterestRateBps,
        ...scheduledPricingFields,
        ...openEndedFields,
        frequencyUnit: rolloverTerms.frequencyUnit,
        frequencyInterval: rolloverTerms.frequencyInterval,
        firstDueDate: request.firstDueDate,
        contractedAt: today,
        originLoanId: origin.id,
        originType: kind,
        capitalizedAmountCents: renewal ? 0 : figures.balanceCents - figures.openPrincipalCents,
        lateFeeBps: origin.lateFeeBps,
        lateInterestMonthlyBps: origin.lateInterestMonthlyBps,
        gracePeriodDays: origin.gracePeriodDays,
        roundingStepCents: origin.roundingStepCents,
      });
      await store.audit(auditEntry(actor, "loan.created", row.id, null, row, now));
      return {
        ...toResponse(row),
        originLoanId: origin.id,
        originType: kind,
        capitalizedAmountCents: row.capitalizedAmountCents,
      };
    });
  }

  private async installmentsOf(loanId: string): Promise<InstallmentRow[]> {
    return (await selectInstallmentsByLoan(this.db, [loanId])).get(loanId) ?? [];
  }

  private async requireLoan(id: string): Promise<LoanRow> {
    const loan = await selectLoan(this.db, id);
    if (loan === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
    return loan;
  }

  // Trava o contrato, confere versão e DRAFT, aplica a mudança e grava a auditoria na mesma transação.
  private inDraft(
    actor: RequestActor,
    id: string,
    expectedVersion: number | null,
    action: string,
    apply: (store: LoanStore, current: LoanRow) => Promise<LoanRow>,
  ): Promise<LoanDraftResponse> {
    return loanRepository(this.db).inTransaction(async (store) => {
      const current = await store.findForUpdate(id);
      if (current === null) throw new ProblemException("NOT_FOUND", NOT_FOUND_DETAIL);
      if (expectedVersion === null || expectedVersion !== current.version) {
        throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");
      }
      if (current.status !== "DRAFT") {
        throw new ProblemException("LOAN_NOT_EDITABLE", "Só contrato em rascunho pode ser alterado.");
      }
      const updated = await apply(store, current);
      await store.audit(auditEntry(actor, action, id, current, updated, new Date()));
      return toResponse(updated);
    });
  }
}

function scheduleInputOf(row: LoanRow, disbursedAt: string): ScheduleInput {
  const terms = {
    principal: cents(BigInt(row.principalCents)),
    monthlyInterestRate: bps(BigInt(row.monthlyInterestRateBps)),
    firstDueDate: isoDate(row.firstDueDate),
    frequency: {
      unit: row.frequencyUnit === "DAY" ? ("DAY" as const) : ("MONTH" as const),
      interval: row.frequencyInterval,
    },
    disbursementDate: isoDate(disbursedAt),
    roundingStep: cents(BigInt(row.roundingStepCents)),
    // Contrato pela parcela: o valor fixo vale no lugar do arredondamento ao passo.
    ...(row.installmentAmountCents === null ? {} : { installmentAmount: cents(BigInt(row.installmentAmountCents)) }),
  };
  if (row.type === "INSTALLMENT") {
    if (row.installmentCount === null) throw new ProblemException("INTERNAL_ERROR", "Contrato sem número de parcelas.");
    return { ...terms, type: "INSTALLMENT", count: row.installmentCount };
  }
  if (row.type === "SINGLE_PAYMENT") return { ...terms, type: "SINGLE_PAYMENT" };
  throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
    { field: "type", message: "Tipo de contrato sem cronograma automático." },
  ]);
}

// Origem de renovação ou renegociação: vira RENEWED/RENEGOTIATED e grava o evento (D8; sem DISBURSEMENT, RN-C16).
async function settleOrigin(
  actor: RequestActor,
  store: LoanStore,
  origin: LoanRow,
  successor: LoanRow,
  now: Date,
): Promise<void> {
  const renegotiation = successor.originType === "RENEGOTIATION";
  const settled = await store.settleOrigin(origin.id, renegotiation ? "RENEGOTIATED" : "RENEWED");
  await store.audit(
    auditEntry(actor, renegotiation ? "loan.renegotiated" : "loan.renewed", origin.id, origin, settled, now),
  );
  const envelope = { id: newId(), version: 1, occurredAt: now.toISOString(), aggregateId: origin.id };
  await store.outbox(
    renegotiation
      ? loanRenegotiatedV1.parse({
          ...envelope,
          type: "LoanRenegotiated",
          payload: {
            loanId: origin.id,
            successorLoanId: successor.id,
            capitalizedCents: successor.capitalizedAmountCents,
          },
        })
      : loanRenewedV1.parse({
          ...envelope,
          type: "LoanRenewed",
          payload: { loanId: origin.id, successorLoanId: successor.id },
        }),
  );
}

/** Campos de "Juros mensais com reforço" na criação (RFC-006 §3.1); o esquema já garante a presença deles. */
function createOpenEndedFields(
  request: CreateLoanRequest,
  monthlyInterestRateBps: number,
  roundingStepCents: number,
): LoanDraftChanges {
  if (request.type !== "INTEREST_ONLY") return {};
  const { fixedInstallmentCents, interestBase } = requireOpenEndedFields(
    request.fixedInstallmentCents,
    request.interestBase,
  );
  assertFixedCoversInterest({
    principalCents: request.principalCents,
    monthlyInterestRateBps,
    frequencyUnit: request.frequency.unit,
    frequencyInterval: request.frequency.interval,
    firstDueDate: request.firstDueDate,
    roundingStepCents,
    fixedInstallmentCents,
    interestBase,
  });
  return { fixedInstallmentCents, interestBase };
}
