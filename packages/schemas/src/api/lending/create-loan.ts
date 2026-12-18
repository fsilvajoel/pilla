import { z } from "zod";
import { bpsSchema, idSchema, isoDateSchema, positiveCentsSchema } from "../../common";
import { scheduledPrepaymentFields } from "./scheduled-prepayment";
import { checkTerms, frequencySchema, interestBaseSchema, loanTypeSchema } from "./simulate-loan";

/** Resposta 200 de GET /settings/default-terms (RFC-004, RF-40; RFC-005 `default_terms`). */
export const defaultTermsResponse = z.strictObject({
  lateFeeBps: bpsSchema,
  lateInterestMonthlyBps: bpsSchema,
  gracePeriodDays: z.int().nonnegative(),
  suggestedMonthlyRateBps: bpsSchema,
  roundingStepCents: positiveCentsSchema,
});
export type DefaultTermsResponse = z.infer<typeof defaultTermsResponse>;

/**
 * POST /loans (RFC-004, RF-11): cria em DRAFT. Os encargos vêm preenchidos com o padrão e o ADMIN ajusta antes
 * da ativação (RF-41); o servidor copia o passo de arredondamento do padrão (RN-C12, ADR-0008).
 */
export const createLoanRequest = z
  .strictObject({
    personId: idSchema,
    type: loanTypeSchema,
    principalCents: positiveCentsSchema,
    /** obrigatória em INTEREST_ONLY; nas outras, taxa OU `installmentAmountCents` (a taxa é calculada e gravada) */
    monthlyInterestRateBps: bpsSchema.optional(),
    /** valor de cada parcela, no lugar da taxa (não vale em INTEREST_ONLY) */
    installmentAmountCents: positiveCentsSchema.optional(),
    installmentCount: z.int().positive().optional(),
    /** RFC-006 RN-C21: parcela fixa e base de juros, só em INTEREST_ONLY. */
    fixedInstallmentCents: positiveCentsSchema.optional(),
    interestBase: interestBaseSchema.optional(),
    ...scheduledPrepaymentFields,
    frequency: frequencySchema,
    firstDueDate: isoDateSchema,
    lateFeeBps: bpsSchema,
    lateInterestMonthlyBps: bpsSchema,
    gracePeriodDays: z.int().nonnegative(),
    internalNotes: z.string().trim().min(1).max(2000).optional(),
  })
  .superRefine((r, ctx) => {
    checkTerms(r, ctx, true);
  });
export type CreateLoanRequest = z.infer<typeof createLoanRequest>;
