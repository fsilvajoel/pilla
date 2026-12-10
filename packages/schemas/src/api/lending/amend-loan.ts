import { z } from "zod";
import { bpsSchema, idSchema, isoDateSchema, positiveCentsSchema } from "../../common";
import { frequencySchema, interestBaseSchema, loanTypeSchema } from "./simulate-loan";

/**
 * POST /loans/{id}/amend (ADR-0022): edição de contrato ACTIVE sem pagamento. Os campos do rascunho mais cliente,
 * data e conta do desembolso; tudo opcional (o que falta fica como está). A versão vem no `If-Match`.
 */
export const amendLoanRequest = z
  .strictObject({
    personId: idSchema.optional(),
    type: loanTypeSchema.optional(),
    principalCents: positiveCentsSchema.optional(),
    monthlyInterestRateBps: bpsSchema.optional(),
    /** valor de cada parcela, no lugar da taxa; sem ele (e sem a parcela nova) o contrato volta a valer pela taxa */
    installmentAmountCents: positiveCentsSchema.optional(),
    installmentCount: z.int().positive().optional(),
    fixedInstallmentCents: positiveCentsSchema.optional(),
    interestBase: interestBaseSchema.optional(),
    frequency: frequencySchema.optional(),
    firstDueDate: isoDateSchema.optional(),
    lateFeeBps: bpsSchema.optional(),
    lateInterestMonthlyBps: bpsSchema.optional(),
    gracePeriodDays: z.int().nonnegative().optional(),
    internalNotes: z.string().trim().min(1).max(2000).optional(),
    disbursedAt: isoDateSchema.optional(),
    accountId: idSchema.optional(),
  })
  .refine((r) => r.monthlyInterestRateBps === undefined || r.installmentAmountCents === undefined, {
    message: "Inform either monthlyInterestRateBps or installmentAmountCents, not both",
    path: ["installmentAmountCents"],
  })
  .refine((r) => r.type !== "INTEREST_ONLY" || r.installmentAmountCents === undefined, {
    message: "installmentAmountCents is not valid for INTEREST_ONLY",
    path: ["installmentAmountCents"],
  })
  .refine((r) => r.type !== "SINGLE_PAYMENT" || r.installmentCount === undefined || r.installmentCount === 1, {
    message: "SINGLE_PAYMENT has exactly one installment",
    path: ["installmentCount"],
  });
export type AmendLoanRequest = z.infer<typeof amendLoanRequest>;

/** Por que o contrato não pode ser editado (ADR-0022); a ordem é a da conferência. */
export const loanAmendBlockSchema = z.enum([
  "NOT_ACTIVE",
  "FROM_ROLLOVER",
  "HAS_SUCCESSOR",
  "HAS_PAYMENTS",
  "HAS_PIX_CHARGES",
]);
export type LoanAmendBlock = z.infer<typeof loanAmendBlockSchema>;

/** Resposta 200 de GET /loans/{id}/amendment (ADR-0022): se pode editar, o motivo quando não pode e a conta atual. */
export const loanAmendmentResponse = z
  .strictObject({
    allowed: z.boolean(),
    block: loanAmendBlockSchema.nullable(),
    detail: z.string().min(1).nullable(),
    accountId: idSchema.nullable(),
  })
  .refine((r) => r.allowed === (r.block === null) && (r.block === null) === (r.detail === null), {
    message: "allowed has no block; blocked has block and detail",
    path: ["block"],
  });
export type LoanAmendmentResponse = z.infer<typeof loanAmendmentResponse>;
