import { z } from "zod";
import { bpsSchema, centsSchema, idSchema, isoDateSchema, loanNumberSchema, positiveCentsSchema } from "../../common";
import { frequencySchema, interestBaseSchema, loanTypeSchema } from "./simulate-loan";

/** Glossário: status do contrato (RFC-005 `loans.status`). */
export const loanStatusSchema = z.enum([
  "DRAFT",
  "ACTIVE",
  "PAID_OFF",
  "RENEWED",
  "RENEGOTIATED",
  "WRITTEN_OFF",
  "CANCELLED",
]);
export type LoanStatus = z.infer<typeof loanStatusSchema>;
/** Glossário: situação calculada de um contrato ACTIVE (em dia / em atraso). */
export const loanStandingSchema = z.enum(["CURRENT", "OVERDUE"]);
export type LoanStanding = z.infer<typeof loanStandingSchema>;
/** Glossário: situação calculada da parcela. */
export const installmentStatusSchema = z.enum(["OPEN", "PARTIAL", "PAID", "OVERDUE", "OVERDUE_PARTIAL"]);
export type InstallmentStatus = z.infer<typeof installmentStatusSchema>;

/** Linha da lista de contratos (decisões do Joel de 17/11); `standing` e `nextDueDate` nulos fora de ACTIVE. */
export const loanListItemSchema = z.strictObject({
  id: idSchema,
  loanNumber: loanNumberSchema,
  personName: z.string().min(1),
  /** modalidade, para o selo "juros mensais" (RFC-006 §3.16) */
  type: loanTypeSchema,
  principalCents: positiveCentsSchema,
  outstandingCents: centsSchema,
  status: loanStatusSchema,
  standing: loanStandingSchema.nullable(),
  nextDueDate: isoDateSchema.nullable(),
});
export type LoanListItem = z.infer<typeof loanListItemSchema>;

/** Resposta 200 de GET /loans (RFC-004): página com cursor. */
export const loanListResponse = z.strictObject({
  items: z.array(loanListItemSchema),
  nextCursor: z.string().nullable(),
});
export type LoanListResponse = z.infer<typeof loanListResponse>;

/** Parcela no detalhe (RF-18): valor, quanto já foi pago, o que falta (parcela e encargos cobrados/pagos/em aberto) e situação. */
export const loanInstallmentSchema = z.strictObject({
  number: z.int().positive(),
  dueDate: isoDateSchema,
  totalCents: centsSchema,
  /** pago = principal + juros + encargos (todos os componentes alocados). */
  paidCents: centsSchema,
  /** principal + juros ainda em aberto (sem encargos). */
  openCents: centsSchema,
  /** encargos em aberto hoje (ainda devidos). */
  lateChargesCents: centsSchema,
  /** encargos já pagos na parcela. */
  lateChargesPaidCents: centsSchema,
  /** encargos cobrados = pagos + em aberto. */
  lateChargesChargedCents: centsSchema,
  status: installmentStatusSchema,
  /** RFC-009 §3.4: parte do total que é reforço programado; nulo nos meses sem reforço e em outros tipos. */
  scheduledPrepaymentCents: positiveCentsSchema.nullable().default(null),
});
export type LoanInstallment = z.infer<typeof loanInstallmentSchema>;

/** Reforço no histórico do contrato (RFC-006 §3.10): juros por parcela antes e depois e quando passa a valer. */
export const loanPrepaymentSchema = z.strictObject({
  paymentId: idSchema,
  paidAt: isoDateSchema,
  amountCents: positiveCentsSchema,
  principalCents: positiveCentsSchema,
  interestBeforeCents: centsSchema,
  interestAfterCents: centsSchema,
  effectiveFromDueDate: isoDateSchema.nullable(),
});
export type LoanPrepayment = z.infer<typeof loanPrepaymentSchema>;

/** Bloco `openEnded` do detalhe de INTEREST_ONLY (RFC-006 §3.10); todos os valores são calculados (ADR-0005). */
export const loanOpenEndedSchema = z.strictObject({
  unscheduledPrincipalCents: centsSchema,
  baseDebtCents: centsSchema,
  nextDueDate: isoDateSchema.nullable(),
  nextInterestCents: centsSchema,
  nextAmortizationCents: centsSchema,
  projectedPayoffDate: isoDateSchema.nullable(),
  interestReceivedCents: centsSchema,
  prepayments: z.array(loanPrepaymentSchema),
});
export type LoanOpenEnded = z.infer<typeof loanOpenEndedSchema>;

/**
 * Resposta 200 de GET /loans/{id} (RFC-004, RF-18): condições copiadas (ADR-0008) e calculados (ADR-0005).
 * `interestCents` é a soma dos juros das parcelas (decisões do Joel de 17/11).
 */
export const loanDetailResponse = z.strictObject({
  id: idSchema,
  loanNumber: loanNumberSchema,
  personId: idSchema,
  personName: z.string().min(1),
  type: loanTypeSchema,
  status: loanStatusSchema,
  version: z.int().positive(),
  /** contrato de origem de renovação/renegociação; nulo no contrato normal (DEC-E10-01) */
  originLoanId: idSchema.nullable(),
  standing: loanStandingSchema.nullable(),
  principalCents: positiveCentsSchema,
  monthlyInterestRateBps: bpsSchema,
  /** valor fixo da parcela quando o contrato foi feito pela parcela; nulo quando foi pela taxa (e em INTEREST_ONLY) */
  installmentAmountCents: positiveCentsSchema.nullable(),
  /** nulo em INTEREST_ONLY: contrato aberto, sem data final (RFC-006 §3.1) */
  installmentCount: z.int().positive().nullable(),
  /** RFC-006 §3.1: só em INTEREST_ONLY */
  fixedInstallmentCents: positiveCentsSchema.nullable(),
  interestBase: interestBaseSchema.nullable(),
  /** RFC-009 §3.4: campos congelados de INSTALLMENT_SCHEDULED_PREPAYMENT; nulos nos outros tipos */
  scheduledPrepaymentCents: positiveCentsSchema.nullable().default(null),
  prepaymentEveryPeriods: z.int().positive().nullable().default(null),
  prepaymentPositions: z.array(z.int().positive()).nullable().default(null),
  equivalentRateBps: bpsSchema.nullable().default(null),
  referenceRateBps: bpsSchema.nullable().default(null),
  frequency: frequencySchema,
  firstDueDate: isoDateSchema,
  contractedAt: isoDateSchema,
  disbursedAt: isoDateSchema.nullable(),
  lateFeeBps: bpsSchema,
  lateInterestMonthlyBps: bpsSchema,
  gracePeriodDays: z.int().nonnegative(),
  roundingStepCents: positiveCentsSchema,
  totalCents: centsSchema,
  interestCents: centsSchema,
  paidCents: centsSchema,
  /** RF-24: Σ descontos confirmados e não estornados; `paidCents` continua só dinheiro (ADR-0024). */
  discountCents: centsSchema,
  outstandingCents: centsSchema,
  installments: z.array(loanInstallmentSchema),
  openEnded: loanOpenEndedSchema.nullable(),
});
export type LoanDetailResponse = z.infer<typeof loanDetailResponse>;
