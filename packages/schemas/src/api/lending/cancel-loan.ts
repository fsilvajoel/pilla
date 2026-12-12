import { z } from "zod";
import { idSchema, isoDateSchema, positiveCentsSchema, reasonSchema, signedCentsSchema } from "../../common";

/** POST /loans/{id}/cancellation (ADR-0025): cancela contrato ativo ou quitado lançado por engano; motivo obrigatório. */
export const cancelLoanRequest = z.strictObject({
  reason: reasonSchema,
});
export type CancelLoanRequest = z.infer<typeof cancelLoanRequest>;

/** Por que o contrato não pode ser cancelado (ADR-0025); a ordem é a da conferência. */
export const loanCancelBlockSchema = z.enum(["ALREADY_CANCELLED", "NOT_CANCELLABLE", "FROM_ROLLOVER", "HAS_SUCCESSOR"]);
export type LoanCancelBlock = z.infer<typeof loanCancelBlockSchema>;

/** Pagamento que o cancelamento estorna (CONFIRMED) ou rejeita (PENDING_REVIEW). */
const cancellationPaymentSchema = z.strictObject({
  id: idSchema,
  paidAt: isoDateSchema,
  amountCents: positiveCentsSchema,
  status: z.enum(["CONFIRMED", "PENDING_REVIEW"]),
});

/** Lançamento do Caixa já gravado para o contrato ou seus pagamentos; o cancelamento lança o espelho de cada um. */
const cancellationLedgerEntrySchema = z.strictObject({
  accountId: idSchema,
  type: z.string().min(1),
  component: z.string().min(1).nullable(),
  amountCents: signedCentsSchema,
  entryDate: isoDateSchema,
});

/** Desembolso que volta ao Caixa; nulo quando o contrato não saiu do Caixa. */
const cancellationDisbursementSchema = z.strictObject({
  accountId: idSchema,
  principalCents: positiveCentsSchema,
});

/** Resposta 200 de GET /loans/{id}/cancellation (ADR-0025): se pode cancelar e o que será estornado. */
export const loanCancellationResponse = z
  .strictObject({
    allowed: z.boolean(),
    block: loanCancelBlockSchema.nullable(),
    detail: z.string().min(1).nullable(),
    payments: z.array(cancellationPaymentSchema),
    ledgerEntries: z.array(cancellationLedgerEntrySchema),
    disbursement: cancellationDisbursementSchema.nullable(),
  })
  .refine((r) => r.allowed === (r.block === null) && (r.block === null) === (r.detail === null), {
    message: "allowed has no block; blocked has block and detail",
    path: ["block"],
  });
export type LoanCancellationResponse = z.infer<typeof loanCancellationResponse>;
