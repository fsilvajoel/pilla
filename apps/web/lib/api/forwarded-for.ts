import { headers } from "next/headers";

/**
 * Cabeçalho `x-forwarded-for` a repassar à API (E14 D7): vale só o que o proxy confiável definiu na requisição
 * recebida (`x-forwarded-for`, senão `x-real-ip`); nunca vem do corpo nem da query. Sem cabeçalho, devolve vazio e
 * a API usa o IP da conexão. O IP não é registrado em log.
 */
export async function forwardedForHeader(): Promise<Record<string, string>> {
  const incoming = await headers();
  const forwarded = incoming.get("x-forwarded-for") ?? incoming.get("x-real-ip");
  return forwarded === null ? {} : { "x-forwarded-for": forwarded };
}
