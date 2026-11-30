import { z } from "zod";
import { asciiAlnumPattern } from "../../common";
import { canonicalPixKey, PIX_KEY_ERROR } from "../../pix-key-value";
import { pixKeyTypeSchema } from "../people/pix-key";

// Chave Pix de recebimento ÚNICA do sistema (RF-67, E18-F07, ADR-0020): configuração do gerenciador, sem pessoa.
// Os limites vêm do BR Code (E18 D5): o que o ADMIN grava é o que sai no copia e cola.

/** A chave ocupa o subcampo 01 do campo 26, que comporta 77 caracteres. */
export const PIX_RECEIVER_KEY_MAX = 77;
export const PIX_RECEIVER_NAME_MAX = 25;
export const PIX_RECEIVER_CITY_MAX = 15;

const brCodeText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${String(max)} caracteres`)
    .refine((value) => asciiAlnumPattern.test(value.normalize("NFD")), "Informe ao menos uma letra ou número");

const pixReceiverFields = z.strictObject({
  type: pixKeyTypeSchema,
  key: z.string().trim().min(1, "Informe a chave"),
  receiverName: brCodeText(PIX_RECEIVER_NAME_MAX),
  city: brCodeText(PIX_RECEIVER_CITY_MAX),
});

/** PUT /settings/pix-key (RFC-004): a chave é validada pelo tipo, como a das pessoas, e devolvida na forma canônica. */
export const pixReceiverRequest = pixReceiverFields.transform((request, ctx) => {
  const key = canonicalPixKey(request.type, request.key);
  if (key === null) {
    ctx.addIssue({ code: "custom", path: ["key"], message: PIX_KEY_ERROR[request.type] });
    return z.NEVER;
  }
  if (key.length > PIX_RECEIVER_KEY_MAX) {
    const message = `A chave deve ter no máximo ${String(PIX_RECEIVER_KEY_MAX)} caracteres`;
    ctx.addIssue({ code: "custom", path: ["key"], message });
    return z.NEVER;
  }
  return { ...request, key };
});
export type PixReceiverRequest = z.infer<typeof pixReceiverRequest>;

export const pixReceiverSchema = z.strictObject({
  type: pixKeyTypeSchema,
  key: z.string().min(1),
  receiverName: z.string().min(1),
  city: z.string().min(1),
});
export type PixReceiver = z.infer<typeof pixReceiverSchema>;

/**
 * GET e PUT /settings/pix-key: `receiver` nulo enquanto não há chave (o portal não oferece Pix). `version` vai no
 * `If-Match` da gravação e é 0 antes da primeira.
 */
export const pixReceiverResponse = z.strictObject({
  receiver: pixReceiverSchema.nullable(),
  version: z.int().nonnegative(),
});
export type PixReceiverResponse = z.infer<typeof pixReceiverResponse>;
