import { z } from "zod";
import { idSchema, isoDateSchema, positiveCentsSchema } from "../../common";

/** Glossário: PIX · BOLETO (Boleto) · CASH (Espécie) · BANK_TRANSFER (Transferência). */
export const paymentMethodSchema = z.enum(["PIX", "BOLETO", "CASH", "BANK_TRANSFER"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/** RFC-006 §3.5: pagamento comum ou reforço (amortização extra do principal, só em INTEREST_ONLY). */
export const paymentKindSchema = z.enum(["REGULAR", "PREPAYMENT"]);
export type PaymentKind = z.infer<typeof paymentKindSchema>;

/** RN-D06: motivo obrigatório do desconto, de 1 a 200 caracteres depois de `trim`. */
export const discountReasonSchema = z.string().trim().min(1).max(200);

/**
 * Campos do pagamento (RF-20, E11 D2): a conta de destino é `accountId`, de `GET /accounts`. Sem comprovante
 * (v1.1); a web monta o pagamento com este mesmo esquema.
 */
export const paymentFieldsSchema = z
  .strictObject({
    loanId: idSchema,
    accountId: idSchema,
    paidAt: isoDateSchema,
    amountCents: positiveCentsSchema,
    method: paymentMethodSchema,
    /** RF-25: `REGULAR` (padrão) ou `PREPAYMENT`. */
    kind: paymentKindSchema.optional(),
    /** RF-24, RN-D01: desconto em reais (centavos) na quitação; só com `discountReason`. */
    discountCents: positiveCentsSchema.optional(),
    /** RN-D06: motivo do desconto, 1 a 200 caracteres depois de `trim`; só com `discountCents`. */
    discountReason: discountReasonSchema.optional(),
  })
  .refine((p) => (p.discountCents === undefined) === (p.discountReason === undefined), {
    message: "discountCents and discountReason go together",
    path: ["discountReason"],
  });
export type PaymentFields = z.infer<typeof paymentFieldsSchema>;

/** POST /payments (RFC-004, RF-20): registra em PENDING_REVIEW; o corpo são os cinco campos mais, opcionais, o desconto e o motivo (RF-24). */
export const createPaymentRequest = paymentFieldsSchema;
export type CreatePaymentRequest = z.infer<typeof createPaymentRequest>;
