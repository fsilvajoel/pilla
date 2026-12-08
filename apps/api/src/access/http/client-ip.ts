import type { IncomingMessage } from "node:http";
import { BlockList, isIP } from "node:net";

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
/** Sem endereço de conexão (socket já fechado): valor neutro aceito pela coluna inet. */
const UNKNOWN_IP = "0.0.0.0";

/** Faixas privadas: onde pode estar o servidor web quando roda em outro container. */
const PRIVATE_NETWORKS = new BlockList();
PRIVATE_NETWORKS.addSubnet("10.0.0.0", 8, "ipv4");
PRIVATE_NETWORKS.addSubnet("172.16.0.0", 12, "ipv4");
PRIVATE_NETWORKS.addSubnet("192.168.0.0", 16, "ipv4");
PRIVATE_NETWORKS.addSubnet("fc00::", 7, "ipv6");

export type ClientRequest = Pick<IncomingMessage, "headers" | "socket">;

function isInternal(address: string): boolean {
  return LOOPBACK.has(address) || PRIVATE_NETWORKS.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

function forwardedList(request: ClientRequest): string {
  const header = request.headers["x-forwarded-for"];
  return Array.isArray(header) ? header.join(",") : (header ?? "");
}

/**
 * IP do cliente (E14 D7). Padrão: X-Forwarded-For só vale quando a conexão vem do loopback (o servidor do Next); vale o
 * primeiro endereço da lista, se for um IP. Com PILLA_TRUST_CF_CONNECTING_IP=true (web em outro container, atrás do
 * Cloudflare Tunnel): vale quando a conexão vem do loopback ou de rede privada e o cabeçalho é um único IP, como o web
 * o envia. Em qualquer outro caso, o IP da conexão.
 */
export function clientIp(
  request: ClientRequest,
  trustWeb: boolean = process.env["PILLA_TRUST_CF_CONNECTING_IP"] === "true",
): string {
  const remote = request.socket.remoteAddress;
  if (remote === undefined) return UNKNOWN_IP;
  if (trustWeb ? !isInternal(remote) : !LOOPBACK.has(remote)) return remote;
  const list = forwardedList(request);
  const comma = list.indexOf(",");
  if (trustWeb && (comma !== -1 || list.includes("%"))) return remote;
  const first = (comma === -1 ? list : list.slice(0, comma)).trim();
  return isIP(first) === 0 ? remote : first;
}
