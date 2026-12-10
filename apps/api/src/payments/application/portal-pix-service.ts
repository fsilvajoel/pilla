import { Inject, Injectable } from "@nestjs/common";
import { isoDate, openEndedBalance } from "@pilla/finance";
import {
  idSchema,
  pixChargeResponse,
  pixNoticeResponse,
  portalPixOptionsResponse,
  type PixChargeOption,
  type PixChargeResponse,
  type PixNoticeResponse,
  type PortalPixOptionsResponse,
} from "@pilla/schemas";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { ProblemException } from "../../core/http/problem-exception";
import { recordAudit } from "../../core/public/audit";
import { newId } from "../../core/public/ids";
import { DATABASE, type Database } from "../../db/database";
import { todayInBrasilia } from "../../lending/public/brasilia-today";
import { loadLoanForPayment, type PaymentLoan } from "../../lending/public/loan-for-payment";
import { openInstallmentsWithHistory } from "../../lending/public/open-installments";
import { isActiveAccount } from "../../treasury/public/account-lookup";
import { BrCodeError } from "../domain/br-code";
import { pixOptionsOf, type PixOptionFigures } from "../domain/pix-options";
import type { PixChargeInput, PixProvider } from "../domain/pix-provider";
import {
  findPixChargeById,
  findPixChargeByDay,
  insertPixChargeOnce,
  countPortalNoticesOfDay,
  linkPixChargeToPayment,
} from "../infra/pix-charge-repository";
import {
  hasPendingPortalNotice,
  insertPortalPayment,
  isPendingNoticeConflict,
  lockPersonNotices,
} from "../infra/portal-notice-repository";
import { findPaymentById } from "../infra/payment-repository";
import { findPixReceiver } from "../infra/pix-receiver-repository";
import type { PixChargeRow } from "../infra/schema";
import { confirmedAllocationsByLoan, confirmedPrepaymentsByLoan } from "../public/confirmed-allocations";
import { openEndedPictureOf } from "./open-ended-picture";

type Db = PgDatabase<PgQueryResultHKT>;

/** Token de injeção da porta de geração (ADR-0018 item 8). */
export const PIX_PROVIDER: unique symbol = Symbol("PIX_PROVIDER");

/** Máximo de avisos por pessoa por dia, rejeitados inclusive (ADR-0018 item 5, E18 D6). */
const DAILY_NOTICE_LIMIT = 3;

// Igual para "não é seu", "não existe" e "não é um id": o corpo não pode dizer qual (E15 D10, E18 D1).
const NOT_FOUND = "Recurso não encontrado.";
const notFound = (): ProblemException => new ProblemException("NOT_FOUND", NOT_FOUND);
const unavailable = (): ProblemException =>
  new ProblemException("PIX_CHARGE_UNAVAILABLE", "Não é possível gerar a cobrança Pix deste contrato.");
const alreadyNotified = (): ProblemException =>
  new ProblemException("PAYMENT_ALREADY_NOTIFIED", "O pagamento deste contrato já foi avisado.");

type Receiver = PixChargeInput["receiver"];
type Offer = {
  readonly accountId: string;
  readonly receiver: Receiver;
  readonly receiverVersion: number;
  readonly options: PixOptionFigures[];
  /** RFC-006 §3.14: faixa do reforço (1 centavo até a quitação do dia); nulo fora de juros mensais. */
  readonly prepayment: { readonly minCents: number; readonly maxCents: number } | null;
};

/** Contrato do cliente ou 404; contrato de outra pessoa é igual a inexistente (E15 D10). */
async function ownLoan(db: Db, personId: string, loanId: string, forUpdate: boolean): Promise<PaymentLoan> {
  if (!idSchema.safeParse(loanId).success) throw notFound();
  const loan = await loadLoanForPayment(db, loanId, { forUpdate });
  if (loan === null || loan.personId !== personId) throw notFound();
  return loan;
}

/**
 * O que o contrato oferece hoje (E18 D2, D3): `null` se não está disponível (contrato fora de ACTIVE, conta
 * inativa, sistema sem chave de recebimento, nada em aberto). O recebedor é sempre a chave única do sistema
 * (ADR-0020); a conta do contrato só diz onde o pagamento entra. O valor usa a mesma leitura da prévia de alocação.
 */
async function offerOf(db: Db, loan: PaymentLoan, today: string): Promise<Offer | null> {
  if (loan.status !== "ACTIVE" || loan.accountId === null) return null;
  if (!(await isActiveAccount(db, loan.accountId))) return null;
  const receiver = await findPixReceiver(db);
  if (receiver === null) return null;
  const picture = openEndedPictureOf(
    loan,
    loan.openEnded === null ? [] : await confirmedPrepaymentsByLoan(db, loan.id),
    today,
  );
  const opens = openInstallmentsWithHistory(picture.installments, await confirmedAllocationsByLoan(db, loan.id));
  const options = pixOptionsOf(opens, loan.lateTerms, isoDate(today));
  const payoff = Number(openEndedBalance(opens, picture.unscheduled, loan.lateTerms, isoDate(today)));
  const prepayment = loan.openEnded !== null && payoff > 0 ? { minCents: 1, maxCents: payoff } : null;
  if (options.length === 0 && prepayment === null) return null;
  return {
    accountId: loan.accountId,
    receiver: { key: receiver.keyValue, name: receiver.receiverName, city: receiver.city },
    receiverVersion: receiver.version,
    options,
    prepayment,
  };
}

/**
 * A opção escolhida com o valor a cobrar. O reforço (ADR-0023 item 7) leva o valor do cliente, validado entre
 * 1 centavo e a quitação do dia (422 PREPAYMENT_AMOUNT_OUT_OF_RANGE); as demais saem do servidor.
 */
function chosenOption(
  offer: Offer,
  option: PixChargeOption,
  requested: number | undefined,
): PixOptionFigures | undefined {
  if (option !== "PREPAYMENT") return offer.options.find((item) => item.option === option);
  const range = offer.prepayment;
  if (range === null || requested === undefined) return undefined;
  if (requested < range.minCents || requested > range.maxCents) {
    throw new ProblemException(
      "PREPAYMENT_AMOUNT_OUT_OF_RANGE",
      "O valor do reforço deve ficar entre 1 centavo e a quitação do dia.",
    );
  }
  return { option, amountCents: requested, installmentNumbers: [] };
}

/**
 * Cobrança Pix do portal (ADR-0018, RF-65, RF-66): opções com valor calculado no servidor, geração da cobrança do dia
 * e aviso de pagamento. O aviso grava só um pagamento PENDING_REVIEW: não aloca, não lança e não muda o saldo (RN-R01).
 * A pessoa vem sempre da sessão. A chave Pix só sai dentro do BR Code, nunca em auditoria ou log (E18 D8).
 */
@Injectable()
export class PortalPixService {
  private readonly db: Database;
  private readonly provider: PixProvider;

  constructor(@Inject(DATABASE) db: Database, @Inject(PIX_PROVIDER) provider: PixProvider) {
    this.db = db;
    this.provider = provider;
  }

  /** Opções disponíveis do contrato, com o valor de hoje; lista vazia quando indisponível (E18 D2). */
  async options(personId: string, loanId: string): Promise<PortalPixOptionsResponse> {
    const loan = await ownLoan(this.db, personId, loanId, false);
    const offer = await offerOf(this.db, loan, todayInBrasilia(new Date()));
    return portalPixOptionsResponse.parse({
      options: offer?.options ?? [],
      pendingNotice: await hasPendingPortalNotice(this.db, loan.id),
      prepayment: offer?.prepayment ?? null,
    });
  }

  /**
   * Gera (ou devolve) a cobrança do dia. O contrato fica travado até o fim da transação, na mesma ordem do aviso
   * (pessoa, contrato, cobrança), para o aviso e a geração não correrem entre si.
   */
  async createCharge(
    personId: string,
    loanId: string,
    option: PixChargeOption,
    requestedAmountCents: number | undefined,
    ip: string | null,
  ): Promise<PixChargeResponse> {
    const now = new Date();
    const today = todayInBrasilia(now);
    return this.db.transaction(async (tx) => {
      const loan = await ownLoan(tx, personId, loanId, true);
      const offer = await offerOf(tx, loan, today);
      const chosen = offer === null ? undefined : chosenOption(offer, option, requestedAmountCents);
      if (offer === null || chosen === undefined) throw unavailable();
      if (await hasPendingPortalNotice(tx, loan.id)) throw alreadyNotified();
      const key = {
        loanId: loan.id,
        option,
        amountCents: chosen.amountCents,
        chargeDate: today,
        accountId: offer.accountId,
        receiverVersion: offer.receiverVersion,
      };
      const existing = await findPixChargeByDay(tx, key);
      if (existing !== null) return chargeResponse(existing);
      const id = newId();
      const built = await this.build(id, chosen.amountCents, offer.receiver);
      const stored = await insertPixChargeOnce(tx, { id, personId, ...key, ...built });
      if (stored.id === id) {
        // Sem a chave nem o BR Code: a auditoria guarda só o que identifica a cobrança (E18 D8).
        await recordAudit(tx, {
          id: newId(),
          actorType: "CLIENT",
          actorId: personId,
          action: "pix_charge.generated",
          entityType: "pix_charge",
          entityId: id,
          before: null,
          after: { id, loanId: loan.id, option, amountCents: chosen.amountCents, txid: stored.txid, chargeDate: today },
          at: now,
          ip,
        });
      }
      return chargeResponse(stored);
    });
  }

  /**
   * Avisa que pagou (RF-66, E18 D6). Uma transação trava, nesta ordem, os avisos da pessoa (limite diário entre
   * contratos), o contrato e a cobrança; repetir o aviso de cobrança ainda em conferência devolve o mesmo pagamento.
   */
  async notify(personId: string, chargeId: string, ip: string | null): Promise<PixNoticeResponse> {
    if (!idSchema.safeParse(chargeId).success) throw notFound();
    const now = new Date();
    const today = todayInBrasilia(now);
    return this.db.transaction(async (tx) => {
      await lockPersonNotices(tx, personId);
      const probe = await findPixChargeById(tx, chargeId, false);
      if (probe === null || probe.personId !== personId) throw notFound();
      const loan = await ownLoan(tx, personId, probe.loanId, true);
      const charge = await findPixChargeById(tx, chargeId, true);
      if (charge === null) throw notFound();
      if (charge.paymentId !== null) {
        // Sem trava: a conferência trava pagamento e depois contrato; travar aqui na ordem inversa daria deadlock.
        const payment = await findPaymentById(tx, charge.paymentId);
        if (payment?.status !== "PENDING_REVIEW") throw alreadyNotified();
        return pixNoticeResponse.parse({ paymentId: payment.id, status: "PENDING_REVIEW" });
      }
      if (charge.chargeDate !== today) {
        throw new ProblemException("PIX_CHARGE_EXPIRED", "A cobrança expirou. Gere outra para avisar o pagamento.");
      }
      if (loan.status !== "ACTIVE") throw unavailable();
      if (await hasPendingPortalNotice(tx, loan.id)) throw alreadyNotified();
      if ((await countPortalNoticesOfDay(tx, personId, today)) >= DAILY_NOTICE_LIMIT) {
        throw new ProblemException("TOO_MANY_REQUESTS", "Limite de avisos de hoje atingido. Tente amanhã.");
      }
      const paymentId = newId();
      const stored = await insertPortalPayment(tx, {
        id: paymentId,
        loanId: loan.id,
        personId,
        accountId: charge.accountId,
        paidAt: charge.chargeDate,
        amountCents: charge.amountCents,
        method: "PIX",
        kind: charge.option === "PREPAYMENT" ? "PREPAYMENT" : "REGULAR",
        channel: "PORTAL",
        status: "PENDING_REVIEW",
        isRecovery: false,
        createdBy: null,
      }).catch((error: unknown) => {
        if (isPendingNoticeConflict(error)) throw alreadyNotified();
        throw error;
      });
      if ((await linkPixChargeToPayment(tx, charge.id, stored.id)) === null) {
        throw new Error("pix charge was linked by another transaction");
      }
      await recordAudit(tx, {
        id: newId(),
        actorType: "CLIENT",
        actorId: personId,
        action: "payment.notified",
        entityType: "payment",
        entityId: stored.id,
        before: null,
        after: {
          id: stored.id,
          loanId: stored.loanId,
          personId: stored.personId,
          accountId: stored.accountId,
          paidAt: stored.paidAt,
          amountCents: stored.amountCents,
          method: stored.method,
          kind: stored.kind,
          channel: stored.channel,
          status: stored.status,
          pixChargeId: charge.id,
          txid: charge.txid,
        },
        at: now,
        ip,
      });
      return pixNoticeResponse.parse({ paymentId: stored.id, status: "PENDING_REVIEW" });
    });
  }

  /** Monta o BR Code pela porta; dado que não cabe nele é 422, qualquer outro erro sobe (E18-F01 A4). */
  private async build(
    chargeId: string,
    amountCents: number,
    receiver: Receiver,
  ): Promise<{ txid: string; brCode: string }> {
    try {
      return await this.provider.createCharge({ chargeId, amountCents, receiver });
    } catch (error) {
      if (error instanceof BrCodeError) throw unavailable();
      throw error;
    }
  }
}

function chargeResponse(row: PixChargeRow): PixChargeResponse {
  return pixChargeResponse.parse({
    id: row.id,
    option: row.option,
    amountCents: row.amountCents,
    txid: row.txid,
    brCode: row.brCode,
    chargeDate: row.chargeDate,
  });
}
