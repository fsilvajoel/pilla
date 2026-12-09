import { z } from "zod";
import { idSchema, isoDateSchema, positiveCentsSchema } from "../common";
import { eventV1 } from "./envelope";

/**
 * Desembolso desfeito (ADR-0022): conta e valor do desembolso que volta ao caixa, na data `reversedAt`.
 * Genérico de propósito: a edição de contrato ativo usa hoje; o cancelamento de contrato pode reusar.
 */
export const loanDisbursementReversedPayload = z.strictObject({
  loanId: idSchema,
  accountId: idSchema,
  principalCents: positiveCentsSchema,
  reversedAt: isoDateSchema,
});

/** ADR-0022: produtor lending; consumidores treasury (REVERSAL do desembolso). */
export const loanDisbursementReversedV1 = eventV1("LoanDisbursementReversed", loanDisbursementReversedPayload);
export type LoanDisbursementReversedV1 = z.infer<typeof loanDisbursementReversedV1>;
