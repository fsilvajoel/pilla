import { z } from "zod";
import { idSchema, isoDateSchema, pixTxidSchema, positiveCentsSchema } from "../../common";

/** Escolha do cliente na cobrança Pix: próxima parcela ou todas as vencidas (ADR-0018 item 3, E18 D3). */
export const pixChargeOptionSchema = z.enum(["NEXT_INSTALLMENT", "OVERDUE_TOTAL"]);
export type PixChargeOption = z.infer<typeof pixChargeOptionSchema>;

/** POST /portal/loans/{id}/pix-charges (E18 D1): o valor nunca vem do navegador (ADR-0018 item 1). */
export const pixChargeRequest = z.strictObject({
  option: pixChargeOptionSchema,
});
export type PixChargeRequest = z.infer<typeof pixChargeRequest>;

/** Uma opção disponível, com o valor calculado no servidor (E18 D3). */
export const portalPixOptionSchema = z.strictObject({
  option: pixChargeOptionSchema,
  amountCents: positiveCentsSchema,
  installmentNumbers: z.array(z.int().positive()).min(1),
});
export type PortalPixOption = z.infer<typeof portalPixOptionSchema>;

/** GET /portal/loans/{id}/pix: lista vazia quando indisponível (E18 D2). Nunca expõe a chave (RF-63, E18 D8). */
export const portalPixOptionsResponse = z.strictObject({
  options: z.array(portalPixOptionSchema),
  pendingNotice: z.boolean(),
});
export type PortalPixOptionsResponse = z.infer<typeof portalPixOptionsResponse>;

/** Cobrança gerada; `txid` tem 14 caracteres `[A-Z0-9]` (E18 D4). */
export const pixChargeResponse = z.strictObject({
  id: idSchema,
  option: pixChargeOptionSchema,
  amountCents: positiveCentsSchema,
  txid: pixTxidSchema,
  brCode: z.string().min(1),
  chargeDate: isoDateSchema,
});
export type PixChargeResponse = z.infer<typeof pixChargeResponse>;

/** POST /portal/pix-charges/{id}/notify: o aviso não altera saldo (ADR-0018 item 4). */
export const pixNoticeResponse = z.strictObject({
  paymentId: idSchema,
  status: z.literal("PENDING_REVIEW"),
});
export type PixNoticeResponse = z.infer<typeof pixNoticeResponse>;
