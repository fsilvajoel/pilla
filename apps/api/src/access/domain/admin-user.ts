/** Regras de domínio para contas de administrador (RN-A06 a RN-A14). TS puro, sem framework. */

const USERNAME_MIN = 1;
const USERNAME_MAX = 100;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 200;

/** Dados de entrada normalizados para criar ou editar um administrador. */
export type AdminUserInput = {
  readonly username: string;
  readonly password?: string;
};

/** Resultado da validação de login. */
export type ValidatedLogin = { readonly username: string };

/** Normaliza o login: remove espaços nas extremidades. Não altera caixa (RN-A07: busca é case-insensitive na aplicação). */
export function normalizeUsername(username: string): string {
  return username.trim();
}

/** Valida o login normalizado (RN-A07). Lança erro com mensagem em pt-BR sem revelar se o login existe. */
export function validateUsername(username: string): ValidatedLogin {
  const normalized = normalizeUsername(username);
  if (normalized.length < USERNAME_MIN || normalized.length > USERNAME_MAX) {
    throw new Error(`o login deve ter de ${String(USERNAME_MIN)} a ${String(USERNAME_MAX)} caracteres`);
  }
  return { username: normalized };
}

/** Valida a senha (mesma política do acesso ADMIN existente, seed-admin.ts). Não cria política paralela (PRD-002 §12). */
export function validatePassword(password: string): void {
  const length = Array.from(password).length;
  if (length < PASSWORD_MIN || length > PASSWORD_MAX) {
    throw new Error(`a senha deve ter de ${String(PASSWORD_MIN)} a ${String(PASSWORD_MAX)} caracteres`);
  }
}

/** Dados visíveis de um administrador na listagem/resposta: nunca inclui senha nem hash (RN-A08). */
export type AdminUserView = {
  readonly id: string;
  readonly username: string;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly lastLoginAt: Date | null;
  readonly version: number;
};
