/**
 * Cabeçalhos de segurança de todas as respostas do web. A CSP cobre só o que não depende de nonce: não restringe
 * scripts nem estilos. HSTS sem includeSubDomains: o domínio pode ter outros serviços.
 */
export const securityHeaders: readonly { readonly key: string; readonly value: string }[] = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
