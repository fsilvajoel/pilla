import { z } from "zod";
import { idSchema, isoDateSchema } from "../../common";

/** POST /loans/{id}/activate (RFC-004). `accountId` é opcional: renovação e renegociação herdam a conta da origem (DEC-E10-01). */
export const activateLoanRequest = z.strictObject({
  disbursedAt: isoDateSchema,
  accountId: idSchema.optional(),
});
export type ActivateLoanRequest = z.infer<typeof activateLoanRequest>;
