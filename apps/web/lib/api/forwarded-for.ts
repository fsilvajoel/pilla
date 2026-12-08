import { isIP } from "node:net";
import { headers } from "next/headers";

/** Opt-in do deploy atrás do Cloudflare Tunnel (docs/dev/deploy.md). Desligado por padrão. */
function trustsCloudflare(): boolean {
  return process.env.PILLA_TRUST_CF_CONNECTING_IP === "true";
}

/**
 * Cabeçalho `x-forwarded-for` a repassar à API (E14 D7); nunca vem do corpo nem da query. Com o opt-in, vale só o
 * `cf-connecting-ip` (definido pela Cloudflare) que seja um único IP; o `x-forwarded-for` recebido é descartado. Sem o
 * opt-in (desenvolvimento), vale `x-forwarded-for`, senão `x-real-ip`. Sem valor, devolve vazio e a API usa o IP da
 * conexão. O IP não é registrado em log.
 */
export async function forwardedForHeader(): Promise<Record<string, string>> {
  const incoming = await headers();
  if (!trustsCloudflare()) {
    const forwarded = incoming.get("x-forwarded-for") ?? incoming.get("x-real-ip");
    return forwarded === null ? {} : { "x-forwarded-for": forwarded };
  }
  const ip = incoming.get("cf-connecting-ip") ?? "";
  return isIP(ip) === 0 || ip.includes("%") ? {} : { "x-forwarded-for": ip };
}

/**
 * Para as demais chamadas (auditoria e sessões): repassa o IP só com o opt-in. Sem ele, nada muda em desenvolvimento.
 */
export async function trustedClientIpHeader(): Promise<Record<string, string>> {
  return trustsCloudflare() ? forwardedForHeader() : {};
}
