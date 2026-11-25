import { z } from "zod";
import { idSchema } from "../../common";
import { canonicalPixKey, PIX_KEY_ERROR } from "../../pix-key-value";

/** Tipos de chave PIX (RFC-005 `pix_keys.type`). */
export const pixKeyTypeSchema = z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "RANDOM"]);
export type PixKeyType = z.infer<typeof pixKeyTypeSchema>;

const pixKeyValue = z.string().trim().min(1).max(140);

/** Chave PIX de uma pessoa (RFC-005 `pix_keys`, RF-02). */
export const pixKeySchema = z.strictObject({
  id: idSchema,
  type: pixKeyTypeSchema,
  value: pixKeyValue,
  isPrimary: z.boolean(),
});
export type PixKey = z.infer<typeof pixKeySchema>;

const pixKeyRequestFields = z.strictObject({
  type: pixKeyTypeSchema,
  value: pixKeyValue,
  isPrimary: z.boolean().optional(),
});

/** POST /people/{id}/pix-keys (RFC-004, RF-02). `isPrimary` omitido = false. O valor é validado pelo tipo (DEF-018) e devolvido na forma canônica. */
export const createPixKeyRequest = pixKeyRequestFields.transform((request, ctx) => {
  const value = canonicalPixKey(request.type, request.value);
  if (value === null) {
    ctx.addIssue({ code: "custom", path: ["value"], message: PIX_KEY_ERROR[request.type] });
    return z.NEVER;
  }
  return { ...request, value };
});
export type CreatePixKeyRequest = z.infer<typeof createPixKeyRequest>;

/**
 * PATCH /pix-keys/{id} (RFC-004, RF-02): só os campos enviados mudam. Com `type` e `value` juntos o valor é validado
 * aqui; com só um deles, quem valida contra o outro (o que já está gravado) é o serviço.
 */
export const updatePixKeyRequest = pixKeyRequestFields.partial().superRefine((request, ctx) => {
  if (
    request.type !== undefined &&
    request.value !== undefined &&
    canonicalPixKey(request.type, request.value) === null
  ) {
    ctx.addIssue({ code: "custom", path: ["value"], message: PIX_KEY_ERROR[request.type] });
  }
});
export type UpdatePixKeyRequest = z.infer<typeof updatePixKeyRequest>;
