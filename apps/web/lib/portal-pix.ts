import { ApiProblem } from "@/lib/api/problem";
import { portalTexts } from "@/lib/portal-texts";

/** Resultado das ações do Pix no portal; o texto já vem em linguagem simples (E18-F04). */
export type PortalPixActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      /** O aviso já existe: a tela relê o estado no servidor (E18 D6, DEF-022). */
      readonly alreadyNotified: boolean;
      /** O código venceu: a tela volta para as opções (E18 D6). */
      readonly expired: boolean;
      readonly message: string;
    };

/** Atraso em algum contrato impede gerar Pix em todos. */
export function portalPixBlocked(): Extract<PortalPixActionResult<never>, { ok: false }> {
  return { ok: false, alreadyNotified: false, expired: false, message: portalTexts.detail.pix.blocked };
}

/** Erro da API vira resultado da tela, sem detalhe interno. 401 é tratado antes, na action. */
export function toPortalPixError(error: unknown): Extract<PortalPixActionResult<never>, { ok: false }> {
  const t = portalTexts.detail.pix;
  const base = { alreadyNotified: false, expired: false };
  if (error instanceof ApiProblem) {
    if (error.code === "PAYMENT_ALREADY_NOTIFIED") {
      return { ok: false, ...base, alreadyNotified: true, message: t.errors.PAYMENT_ALREADY_NOTIFIED };
    }
    if (error.code === "PIX_CHARGE_EXPIRED")
      return { ok: false, ...base, expired: true, message: t.errors.PIX_CHARGE_EXPIRED };
    if (error.code === "PIX_CHARGE_UNAVAILABLE")
      return { ok: false, ...base, message: t.errors.PIX_CHARGE_UNAVAILABLE };
    if (error.status === 429) return { ok: false, ...base, message: t.errors.TOO_MANY_REQUESTS };
  }
  return { ok: false, ...base, message: t.errors.generic };
}
