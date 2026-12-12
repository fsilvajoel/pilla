import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgSchema, text, uniqueIndex, unique, uuid } from "drizzle-orm/pg-core";
import { cents, instant } from "../../db/columns";

// Schema `payments` (RFC-005 §5): pagamentos e a alocação de cada um nas parcelas.
export const paymentsSchema = pgSchema("payments");

// Pagamento (RFC-005 §5). Contrato, pessoa, conta e comprovante são de outros módulos: só uuid e índice (ADR-0002).
// O comprovante é obrigatório fora de CASH (RN-R06), regra validada na aplicação.
export const payments = paymentsSchema.table(
  "payments",
  {
    id: uuid("id").primaryKey(),
    loanId: uuid("loan_id").notNull(),
    // Cópia para a consulta do portal sem passar por `lending`.
    personId: uuid("person_id").notNull(),
    accountId: uuid("account_id").notNull(),
    paidAt: date("paid_at").notNull(),
    amountCents: cents("amount_cents").notNull(),
    // ADR-0024: desconto na quitação (centavos) e motivo; só no canal ADMIN. Desconto não é dinheiro.
    discountCents: cents("discount_cents").notNull().default(0),
    discountReason: text("discount_reason"),
    // RFC-006 §3.5: REGULAR = pagamento comum; PREPAYMENT = reforço (só em INTEREST_ONLY).
    kind: text("kind").notNull().default("REGULAR"),
    method: text("method").notNull(),
    receiptAttachmentId: uuid("receipt_attachment_id"),
    pixEndToEndId: text("pix_end_to_end_id"),
    channel: text("channel").notNull(),
    status: text("status").notNull(),
    isRecovery: boolean("is_recovery").notNull().default(false),
    idempotencyKey: text("idempotency_key"),
    confirmedAt: instant("confirmed_at"),
    confirmedBy: uuid("confirmed_by"),
    reversedAt: instant("reversed_at"),
    reversedBy: uuid("reversed_by"),
    reversalReason: text("reversal_reason"),
    rejectedAt: instant("rejected_at"),
    rejectedBy: uuid("rejected_by"),
    rejectionReason: text("rejection_reason"),
    createdAt: instant("created_at").notNull().defaultNow(),
    // Nulo só no canal PORTAL, onde o autor é a própria pessoa (E18 D7); o CHECK abaixo garante.
    createdBy: uuid("created_by"),
    updatedAt: instant("updated_at").notNull().defaultNow(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    index("payments_loan_id_status_idx").on(t.loanId, t.status),
    index("payments_pending_review_idx")
      .on(t.status)
      .where(sql`${t.status} = 'PENDING_REVIEW'`),
    index("payments_person_id_idx").on(t.personId),
    index("payments_account_id_idx").on(t.accountId),
    index("payments_receipt_attachment_id_idx").on(t.receiptAttachmentId),
    uniqueIndex("payments_pix_end_to_end_id_key")
      .on(t.pixEndToEndId)
      .where(sql`${t.pixEndToEndId} IS NOT NULL`),
    unique("payments_idempotency_key_key").on(t.idempotencyKey),
    check("payments_kind_check", sql`${t.kind} IN ('REGULAR', 'PREPAYMENT')`),
    check("payments_amount_cents_check", sql`${t.amountCents} > 0`),
    check("payments_method_check", sql`${t.method} IN ('PIX', 'BOLETO', 'CASH', 'BANK_TRANSFER')`),
    check("payments_discount_cents_check", sql`${t.discountCents} >= 0`),
    check(
      "payments_discount_reason_check",
      sql`(${t.discountCents} = 0 AND ${t.discountReason} IS NULL) OR (${t.discountCents} > 0 AND ${t.discountReason} IS NOT NULL AND btrim(${t.discountReason}) <> '')`,
    ),
    check("payments_discount_channel_check", sql`${t.discountCents} = 0 OR ${t.channel} = 'ADMIN'`),
    check("payments_channel_check", sql`${t.channel} IN ('ADMIN', 'PORTAL')`),
    // E18 D7: created_by nulo se e só se o canal é PORTAL.
    check("payments_created_by_channel_check", sql`(${t.createdBy} IS NULL) = (${t.channel} = 'PORTAL')`),
    // E18 D6: no máximo um aviso do portal em conferência por contrato.
    uniqueIndex("payments_portal_pending_review_loan_key")
      .on(t.loanId)
      .where(sql`${t.status} = 'PENDING_REVIEW' AND ${t.channel} = 'PORTAL'`),
    check("payments_status_check", sql`${t.status} IN ('PENDING_REVIEW', 'CONFIRMED', 'REVERSED', 'REJECTED')`),
  ],
);

export type PaymentRow = typeof payments.$inferSelect;

// Alocação do pagamento numa parcela (RFC-005 §5): só acrescenta; o estorno marca reversed_at.
// Valor pago de uma parcela = soma das alocações não estornadas (calculado, ADR-0005).
export const paymentAllocations = paymentsSchema.table(
  "payment_allocations",
  {
    id: uuid("id").primaryKey(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id),
    loanId: uuid("loan_id").notNull(),
    // Nulo = abate do principal não parcelado (RFC-006 §3.6): só principal, kind PAYMENT.
    installmentId: uuid("installment_id"),
    lateChargesCents: cents("late_charges_cents").notNull(),
    interestCents: cents("interest_cents").notNull(),
    principalCents: cents("principal_cents").notNull(),
    // ADR-0024: PAYMENT = dinheiro; DISCOUNT = abatimento da quitação (principal sempre 0).
    kind: text("kind").notNull().default("PAYMENT"),
    reversedAt: instant("reversed_at"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("payment_allocations_open_installment_id_idx")
      .on(t.installmentId)
      .where(sql`${t.reversedAt} IS NULL`),
    index("payment_allocations_loan_id_idx").on(t.loanId),
    index("payment_allocations_open_prepayment_loan_id_idx")
      .on(t.loanId)
      .where(sql`${t.installmentId} IS NULL AND ${t.reversedAt} IS NULL`),
    check(
      "payment_allocations_installment_check",
      sql`${t.installmentId} IS NOT NULL OR (${t.kind} = 'PAYMENT' AND ${t.lateChargesCents} = 0 AND ${t.interestCents} = 0 AND ${t.principalCents} > 0)`,
    ),
    index("payment_allocations_payment_id_idx").on(t.paymentId),
    check("payment_allocations_late_charges_cents_check", sql`${t.lateChargesCents} >= 0`),
    check("payment_allocations_interest_cents_check", sql`${t.interestCents} >= 0`),
    check("payment_allocations_principal_cents_check", sql`${t.principalCents} >= 0`),
    check("payment_allocations_kind_check", sql`${t.kind} IN ('PAYMENT', 'DISCOUNT')`),
    check("payment_allocations_discount_principal_check", sql`${t.kind} = 'PAYMENT' OR ${t.principalCents} = 0`),
  ],
);

export type PaymentAllocationRow = typeof paymentAllocations.$inferSelect;

// Cobrança Pix gerada no portal (ADR-0018, RFC-005 §5). Contrato, pessoa e conta são de outros módulos: só uuid, sem FK
// (ADR-0002). O valor fica congelado na geração; `payment_id` liga ao aviso de pagamento (E18 D6).
export const pixCharges = paymentsSchema.table(
  "pix_charges",
  {
    id: uuid("id").primaryKey(),
    loanId: uuid("loan_id").notNull(),
    personId: uuid("person_id").notNull(),
    accountId: uuid("account_id").notNull(),
    option: text("option").notNull(),
    amountCents: cents("amount_cents").notNull(),
    txid: text("txid").notNull(),
    chargeDate: date("charge_date").notNull(),
    // Versão da chave de recebimento que gerou o BR Code (ADR-0020): trocada a chave, a do dia não é reaproveitada.
    // 0 só nas cobranças anteriores à chave do sistema.
    receiverVersion: integer("receiver_version").notNull().default(0),
    brCode: text("br_code").notNull(),
    paymentId: uuid("payment_id").references(() => payments.id),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("pix_charges_txid_key").on(t.txid),
    unique("pix_charges_payment_id_key").on(t.paymentId),
    // Só a cobrança ainda sem aviso é única no dia: depois do "já paguei" a próxima cobrança é outra (ADR-0018).
    uniqueIndex("pix_charges_day_key")
      .on(t.loanId, t.option, t.amountCents, t.chargeDate, t.accountId, t.receiverVersion)
      .where(sql`${t.paymentId} IS NULL`),
    index("pix_charges_person_id_charge_date_idx").on(t.personId, t.chargeDate),
    check("pix_charges_amount_cents_check", sql`${t.amountCents} > 0`),
    check("pix_charges_option_check", sql`${t.option} IN ('NEXT_INSTALLMENT', 'OVERDUE_TOTAL', 'PREPAYMENT')`),
  ],
);

export type PixChargeRow = typeof pixCharges.$inferSelect;

// Chave Pix de recebimento do sistema (ADR-0020, RF-67, RFC-005 §5): uma única, do gerenciador, sem vínculo com pessoa
// nem conta. A linha única é garantida pela chave em `singleton`; a troca é por versão.
export const pixReceiver = paymentsSchema.table(
  "pix_receiver",
  {
    id: uuid("id").primaryKey(),
    singleton: boolean("singleton").notNull().default(true),
    keyType: text("key_type").notNull(),
    keyValue: text("key_value").notNull(),
    receiverName: text("receiver_name").notNull(),
    city: text("city").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
    updatedBy: uuid("updated_by").notNull(),
  },
  (t) => [
    unique("pix_receiver_singleton_key").on(t.singleton),
    check("pix_receiver_singleton_check", sql`${t.singleton}`),
    check("pix_receiver_key_type_check", sql`${t.keyType} IN ('CPF', 'CNPJ', 'EMAIL', 'PHONE', 'RANDOM')`),
  ],
);

export type PixReceiverRow = typeof pixReceiver.$inferSelect;
