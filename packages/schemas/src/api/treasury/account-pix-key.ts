import { z } from "zod";
import { idSchema } from "../../common";

/** PUT /accounts/{id}/pix-key (RFC-004, RF-67): vincula a chave Pix da conta; `null` desvincula. A versão vem em `If-Match`. */
export const accountPixKeyRequest = z.strictObject({
  pixKeyId: idSchema.nullable(),
});
export type AccountPixKeyRequest = z.infer<typeof accountPixKeyRequest>;
