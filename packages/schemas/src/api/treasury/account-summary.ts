import { z } from "zod";
import { idSchema } from "../../common";
import { balanceCentsSchema } from "./account-statement";

/** Conta resumida: opção da "Conta de destino" do pagamento (RF-20; RFC-005 `accounts`). */
export const accountSummarySchema = z.strictObject({
  id: idSchema,
  name: z.string().trim().min(1).max(100),
  active: z.boolean(),
  /** Saldo derivado: soma dos lançamentos da conta (ADR-0005), com sinal. */
  balanceCents: balanceCentsSchema,
  /** Chave Pix da conta (RF-67, ADR-0018); `null` quando não há chave vinculada. */
  pixKeyId: idSchema.nullable(),
  /** Versão para o `If-Match` de PUT /accounts/{id}/pix-key. */
  version: z.int().positive(),
});
export type AccountSummary = z.infer<typeof accountSummarySchema>;

/** Resposta 200 de GET /accounts (RFC-004). */
export const accountListResponse = z.strictObject({
  items: z.array(accountSummarySchema),
});
export type AccountListResponse = z.infer<typeof accountListResponse>;
