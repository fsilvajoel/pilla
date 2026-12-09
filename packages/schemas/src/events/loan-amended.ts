import { z } from "zod";
import { idSchema, isoDateSchema, positiveCentsSchema } from "../common";
import { eventV1 } from "./envelope";

/** Valores novos do contrato editado (ADR-0022); o desembolso anterior sai em `LoanDisbursementReversed`. */
export const loanAmendedPayload = z.strictObject({
  loanId: idSchema,
  personId: idSchema,
  accountId: idSchema,
  principalCents: positiveCentsSchema,
  disbursedAt: isoDateSchema,
});

/** ADR-0022: produtor lending; consumidores treasury (novo DISBURSEMENT). */
export const loanAmendedV1 = eventV1("LoanAmended", loanAmendedPayload);
export type LoanAmendedV1 = z.infer<typeof loanAmendedV1>;
