import { z } from "zod";
import { bpsSchema, isoDateSchema, positiveCentsSchema } from "../../common";
import { scheduledPrepaymentFields } from "./scheduled-prepayment";
import { checkTerms, frequencySchema, interestBaseSchema, loanTypeSchema } from "./simulate-loan";

/**
 * POST /loans/{id}/renegotiate (RFC-004 §3, RF-14): cria o DRAFT de renegociação com o saldo capitalizado.
 * `firstDueDate` é obrigatório; taxa, prazo e periodicidade só ajustam as condições de origem (RN-C17).
 */
export const renegotiateLoanRequest = z
  .strictObject({
    firstDueDate: isoDateSchema,
    monthlyInterestRateBps: bpsSchema.optional(),
    installmentCount: z.int().positive().optional(),
    frequency: frequencySchema.optional(),
    /** RFC-006 §3.8: modalidade do novo contrato; sem ela, a do contrato de origem. */
    type: loanTypeSchema.optional(),
    fixedInstallmentCents: positiveCentsSchema.optional(),
    interestBase: interestBaseSchema.optional(),
    /** RFC-009 §3.8: campos do reforço programado, só com `type` INSTALLMENT_SCHEDULED_PREPAYMENT */
    ...scheduledPrepaymentFields,
  })
  .superRefine((r, ctx) => {
    if (r.type === "INTEREST_ONLY") checkTerms({ ...r, type: r.type }, ctx, true, true);
    else if (r.type === "INSTALLMENT_SCHEDULED_PREPAYMENT") {
      // o principal do contrato novo é o saldo da origem (calculado no servidor); a soma "total > principal" fica lá
      checkTerms({ ...r, type: r.type }, ctx, false);
    } else if (
      r.scheduledPrepaymentCents !== undefined ||
      r.prepaymentEveryPeriods !== undefined ||
      r.prepaymentPositions !== undefined ||
      r.referenceRateBps !== undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "scheduled prepayment fields need type INSTALLMENT_SCHEDULED_PREPAYMENT",
      });
    } else if (r.fixedInstallmentCents !== undefined || r.interestBase !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "fixedInstallmentCents and interestBase need type INTEREST_ONLY",
      });
    }
  });
export type RenegotiateLoanRequest = z.infer<typeof renegotiateLoanRequest>;
