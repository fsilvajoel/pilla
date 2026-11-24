import { logoutAdmin } from "./auth";
import { clearSessionToken } from "./session";

/**
 * Encerra a sessão do admin: tenta o logout na API e sempre apaga o cookie local.
 * Falha da API (rede ou 5xx) é ignorada: a sessão no servidor expira sozinha (DEF-009).
 */
export async function endAdminSession(): Promise<void> {
  try {
    await logoutAdmin();
  } catch {
    // API indisponível: o cookie local é apagado de qualquer jeito.
  } finally {
    await clearSessionToken();
  }
}
