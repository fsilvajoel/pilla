// Erros da API em application/problem+json (RFC 9457), com `code` estável (RFC-004 §6).
import { z } from "zod";
import { idSchema } from "../common";

/** `code` estável (RFC-004 §6). O texto em pt-BR de cada code fica no arquivo de mensagens. */
export const errorCodeSchema = z.enum([
  "VALIDATION_FAILED",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VERSION_CONFLICT",
  "DUPLICATE_CPF",
  "DUPLICATE_USERNAME",
  "LAST_ACTIVE_ADMIN",
  "ADMIN_NOT_FOUND",
  "LOAN_NOT_EDITABLE",
  "LOAN_NOT_ACTIVE",
  "LOAN_NOT_CANCELLABLE",
  "PAYMENT_NOT_PENDING",
  "PAYMENT_NOT_CONFIRMED",
  "INSUFFICIENT_ACCOUNT_BALANCE",
  "FIRST_DUE_DATE_BEFORE_DISBURSEMENT",
  "PAYMENT_EXCEEDS_BALANCE",
  "LOAN_CLOSED_FOR_PAYMENTS",
  "DISCOUNT_NOT_ALLOWED",
  "DISCOUNT_REQUIRES_PAYOFF",
  "DISCOUNT_EXCEEDS_LIMIT",
  "RENEWAL_REQUIRES_INTEREST_PAID",
  "RENEWAL_NOT_ALLOWED_FOR_TYPE",
  "FIXED_INSTALLMENT_BELOW_INTEREST",
  "PREPAYMENT_NOT_ALLOWED",
  "PREPAYMENT_AMOUNT_OUT_OF_RANGE",
  "REVERSAL_BLOCKED_BY_LATER_INSTALLMENT",
  "REVERSAL_BLOCKED_BY_SUCCESSOR",
  "RECEIPT_REQUIRED",
  "DUPLICATE_PIX_TRANSACTION",
  "IDEMPOTENCY_KEY_REUSED",
  "PERSON_WITHOUT_CPF",
  "PIX_CHARGE_EXPIRED",
  "PAYMENT_ALREADY_NOTIFIED",
  "PIX_CHARGE_UNAVAILABLE",
  "TOO_MANY_REQUESTS",
  "INTERNAL_ERROR",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** `code` → status HTTP (RFC-004 §6). */
export const errorStatus: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  DUPLICATE_CPF: 409,
  DUPLICATE_USERNAME: 409,
  LAST_ACTIVE_ADMIN: 409,
  ADMIN_NOT_FOUND: 404,
  LOAN_NOT_EDITABLE: 422,
  LOAN_NOT_ACTIVE: 409,
  LOAN_NOT_CANCELLABLE: 422,
  PAYMENT_NOT_PENDING: 409,
  PAYMENT_NOT_CONFIRMED: 409,
  INSUFFICIENT_ACCOUNT_BALANCE: 422,
  FIRST_DUE_DATE_BEFORE_DISBURSEMENT: 422,
  PAYMENT_EXCEEDS_BALANCE: 422,
  LOAN_CLOSED_FOR_PAYMENTS: 422,
  DISCOUNT_NOT_ALLOWED: 422,
  DISCOUNT_REQUIRES_PAYOFF: 422,
  DISCOUNT_EXCEEDS_LIMIT: 422,
  RENEWAL_REQUIRES_INTEREST_PAID: 422,
  RENEWAL_NOT_ALLOWED_FOR_TYPE: 422,
  FIXED_INSTALLMENT_BELOW_INTEREST: 422,
  PREPAYMENT_NOT_ALLOWED: 422,
  PREPAYMENT_AMOUNT_OUT_OF_RANGE: 422,
  REVERSAL_BLOCKED_BY_LATER_INSTALLMENT: 422,
  REVERSAL_BLOCKED_BY_SUCCESSOR: 422,
  RECEIPT_REQUIRED: 422,
  DUPLICATE_PIX_TRANSACTION: 422,
  IDEMPOTENCY_KEY_REUSED: 409,
  PERSON_WITHOUT_CPF: 422,
  PIX_CHARGE_EXPIRED: 409,
  PAYMENT_ALREADY_NOTIFIED: 409,
  PIX_CHARGE_UNAVAILABLE: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_ERROR: 500,
};

export const problemSchema = z
  .strictObject({
    type: z.string().min(1).optional(),
    title: z.string().min(1),
    status: z.int().min(400).max(599),
    detail: z.string().min(1),
    instance: z.string().min(1).optional(),
    code: errorCodeSchema,
    /** só em VALIDATION_FAILED: um item por campo recusado */
    errors: z
      .array(z.strictObject({ field: z.string().min(1), message: z.string().min(1) }))
      .min(1)
      .optional(),
    /** só em LOAN_CLOSED_FOR_PAYMENTS (RN-R09) */
    successorLoanId: idSchema.optional(),
  })
  .refine((p) => p.status === errorStatus[p.code], { message: "status must match the code", path: ["status"] });
export type Problem = z.infer<typeof problemSchema>;
