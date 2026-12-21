import { z } from "zod";
import {
  centsSchema,
  idSchema,
  instantSchema,
  isoDateSchema,
  loanNumberSchema,
  pixTxidSchema,
  positiveCentsSchema,
} from "../../common";
import { loanStatusSchema } from "../lending/loan-views";
import { paymentKindSchema, paymentMethodSchema } from "./create-payment";

/** Situação do pagamento (RFC-005 §5). */
export const paymentStatusSchema = z.enum(["PENDING_REVIEW", "CONFIRMED", "REVERSED", "REJECTED"]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

/** Origem do pagamento: lançado pelo admin ou avisado pelo portal ("já paguei", ADR-0018). */
export const paymentChannelSchema = z.enum(["ADMIN", "PORTAL"]);
export type PaymentChannel = z.infer<typeof paymentChannelSchema>;

/** Um pagamento nas listas (RFC-004 §3); número do contrato e nome da pessoa vêm dos módulos donos. */
export const paymentListItemSchema = z.strictObject({
  id: idSchema,
  loanId: idSchema,
  loanNumber: loanNumberSchema,
  personId: idSchema,
  personName: z.string().min(1),
  accountId: idSchema,
  paidAt: isoDateSchema,
  amountCents: positiveCentsSchema,
  method: paymentMethodSchema,
  kind: paymentKindSchema,
  status: paymentStatusSchema,
  channel: paymentChannelSchema,
  /** txid da cobrança Pix do aviso, para achar no extrato; nulo fora do portal. */
  txid: pixTxidSchema.nullable(),
  isRecovery: z.boolean(),
  /** RF-24: desconto concedido na quitação (0 sem desconto) e o motivo (nulo sem desconto). */
  discountCents: centsSchema,
  discountReason: z.string().nullable(),
  /** Versão para o `If-Match` de confirmar, rejeitar e estornar. */
  version: z.int().positive(),
  createdAt: instantSchema,
  confirmedAt: instantSchema.nullable(),
  reversedAt: instantSchema.nullable(),
});
export type PaymentListItem = z.infer<typeof paymentListItemSchema>;

/** Quanto do pagamento confirmado foi para cada componente de uma parcela; vazio fora de CONFIRMED. */
export const paymentAllocationSchema = z.strictObject({
  installmentNumber: z.int().positive(),
  lateChargesCents: centsSchema,
  interestCents: centsSchema,
  principalCents: centsSchema,
});
export type PaymentAllocation = z.infer<typeof paymentAllocationSchema>;

/** Resposta de POST /payments (201): o item (com a versão), o motivo do estorno, o status do contrato e as alocações. */
export const paymentResponse = paymentListItemSchema.extend({
  reversalReason: z.string().nullable(),
  loanStatus: loanStatusSchema,
  allocations: z.array(paymentAllocationSchema),
  /** RFC-006 §3.5: principal que abateu o não parcelado (alocação sem parcela); 0 fora de INTEREST_ONLY. */
  prepaymentPrincipalCents: centsSchema,
});
export type PaymentResponse = z.infer<typeof paymentResponse>;

/** GET /payments: filtros e paginação por cursor. `limit` vem como texto na URL: padrão 20, de 1 a 100. `personName` filtra pelo nome da pessoa do contrato, sem acento e sem maiúscula (RF-220, ADR-0002). */
export const paymentListQuery = z.strictObject({
  status: paymentStatusSchema.optional(),
  loanId: idSchema.optional(),
  personName: z.string().trim().min(1).max(100).optional(),
  limit: z
    .string()
    .max(3)
    .refine((text) => text !== "" && Array.from(text).every((char) => "0123456789".includes(char)))
    .transform((text) => Number(text))
    .pipe(z.int().min(1).max(100))
    .default(20),
  cursor: z.string().min(1).max(100).optional(),
});
export type PaymentListQuery = z.infer<typeof paymentListQuery>;

/** Resposta 200 de GET /payments (RFC-004): página com cursor. */
export const paymentListResponse = z.strictObject({
  items: z.array(paymentListItemSchema),
  nextCursor: z.string().nullable(),
});
export type PaymentListResponse = z.infer<typeof paymentListResponse>;
