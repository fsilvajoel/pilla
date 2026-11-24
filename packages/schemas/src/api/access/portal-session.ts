import { z } from "zod";
import { cpfSchema } from "../../common";

/** Teto absoluto da sessão do cliente em segundos (E15 D6, 40 min): a API grava `expires_at` e o `Max-Age` com ele. */
export const PORTAL_SESSION_ABSOLUTE_SECONDS = 40 * 60;

/** POST /portal/session (RFC-004, E15 D2): só o CPF; 204 sem corpo e `Set-Cookie`. */
export const createPortalSessionRequest = z.strictObject({
  cpf: cpfSchema,
});

export type CreatePortalSessionRequest = z.infer<typeof createPortalSessionRequest>;

/** Nome anterior, mantido para quem já o importa. */
export const portalSessionRequest = createPortalSessionRequest;
export type PortalSessionRequest = CreatePortalSessionRequest;
