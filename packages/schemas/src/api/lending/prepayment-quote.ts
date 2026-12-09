import { z } from "zod";
import { centsSchema, isoDateSchema, positiveCentsSchema } from "../../common";

/** Valor na URL: só dígitos, até 12 (centavos inteiros). */
const amountQuerySchema = z
  .string()
  .max(12)
  .refine((text) => text !== "" && Array.from(text).every((char) => "0123456789".includes(char)))
  .transform((text) => Number(text))
  .pipe(positiveCentsSchema);

/** GET /loans/{id}/prepayment-quote?amountCents=&date= (RFC-006 §3.10, RF-26); sem `date`, hoje em Brasília. */
export const prepaymentQuoteQuery = z.strictObject({
  amountCents: amountQuerySchema,
  date: isoDateSchema.optional(),
});
export type PrepaymentQuoteQuery = z.infer<typeof prepaymentQuoteQuery>;

/** GET /portal/loans/{id}/prepayment-quote?amountCents= (RFC-006 §3.14): a data é hoje no servidor. */
export const portalPrepaymentQuoteQuery = z.strictObject({ amountCents: amountQuerySchema });
export type PortalPrepaymentQuoteQuery = z.infer<typeof portalPrepaymentQuoteQuery>;

/** RFC-006 §3.9 `OpenEndedSummary`: situação do contrato antes ou depois do reforço. */
export const prepaymentSummarySchema = z.strictObject({
  unscheduledPrincipalCents: centsSchema,
  nextInterestCents: centsSchema,
  nextAmortizationCents: centsSchema,
  /** nulo = sem fim */
  remainingInstallments: z.int().nonnegative().nullable(),
  payoffDate: isoDateSchema.nullable(),
  futureInterestCents: centsSchema.nullable(),
});
export type PrepaymentSummary = z.infer<typeof prepaymentSummarySchema>;

/** Atalhos do formulário de reforço (RFC-006 §3.15). */
export const prepaymentShortcutsSchema = z.strictObject({
  halfCents: centsSchema,
  payoffCents: centsSchema,
  finishIn6Cents: centsSchema,
  finishIn12Cents: centsSchema,
});
export type PrepaymentShortcuts = z.infer<typeof prepaymentShortcutsSchema>;

/** Simulação do reforço: quanto vai para parcela vencida, quanto abate a dívida e o antes/depois. */
export const prepaymentQuoteBody = z.strictObject({
  date: isoDateSchema,
  amountCents: positiveCentsSchema,
  /** parte que paga parcelas já gravadas (encargos, juros e principal delas) */
  toInstallmentsCents: centsSchema,
  /** parte que abate o principal não parcelado */
  prepaymentPrincipalCents: centsSchema,
  effectiveFromDueDate: isoDateSchema.nullable(),
  before: prepaymentSummarySchema,
  after: prepaymentSummarySchema,
});

/** Resposta 200 de GET /loans/{id}/prepayment-quote. */
export const prepaymentQuoteResponse = prepaymentQuoteBody.extend({ shortcuts: prepaymentShortcutsSchema });
export type PrepaymentQuoteResponse = z.infer<typeof prepaymentQuoteResponse>;

/** Resposta 200 de GET /portal/loans/{id}/prepayment-quote: sem atalhos nem dados internos. */
export const portalPrepaymentQuoteResponse = prepaymentQuoteBody;
export type PortalPrepaymentQuoteResponse = z.infer<typeof portalPrepaymentQuoteResponse>;
