/** Atributo Secure dos cookies de sessão: ligado, exceto com PILLA_COOKIE_SECURE=false (teste manual em http na LAN). Com APP_ENV=production o false é ignorado. */
export function cookieSecure(): boolean {
  return process.env.APP_ENV?.trim() === "production" || process.env.PILLA_COOKIE_SECURE !== "false";
}
