import { z } from "zod";
import { bpsSchema, isoDateSchema, positiveCentsSchema } from "../../common";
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
  })
  .superRefine((r, ctx) => {
    if (r.type === "INTEREST_ONLY") checkTerms({ ...r, type: r.type }, ctx, true, true);
    else if (r.fixedInstallmentCents !== undefined || r.interestBase !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "fixedInstallmentCents and interestBase need type INTEREST_ONLY",
      });
    }
  });
export type RenegotiateLoanRequest = z.infer<typeof renegotiateLoanRequest>;
