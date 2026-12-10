import {
  cpfSchema,
  PORTAL_SESSION_ABSOLUTE_SECONDS,
  pixChargeResponse,
  pixNoticeResponse,
  portalLoanDetailResponse,
  portalLoanListResponse,
  portalPixOptionsResponse,
  type PixChargeOption,
  type PixChargeRequest,
  type PixChargeResponse,
  type PixNoticeResponse,
  type PortalPixOptionsResponse,
  type PortalLoanDetailResponse,
  type PortalLoanListResponse,
  type PortalSessionRequest,
} from "@pilla/schemas";
import { z } from "zod";
import { forwardedForHeader, trustedClientIpHeader } from "./forwarded-for";
import { ApiProblem, parseProblem } from "./problem";

// Só roda no servidor (ADR-0013), como o resto de lib/api.
if (typeof window !== "undefined") {
  throw new Error("lib/api/portal só pode ser usado no servidor");
}

/** Cookie da sessão do portal (E15 D6). A API o emite com Path=/api/v1/portal; a web o regrava para as rotas /portal. */
export const PORTAL_COOKIE = "pilla_portal";
/** Rota que apaga o cookie vencido e leva à entrada com o aviso de sessão vencida (E15-F05A A4). */
export const PORTAL_EXPIRED_PATH = "/portal/sessao-vencida";
/** Teto absoluto da sessão (E15 D6, 40 min), o mesmo da API; usado quando ela não manda Max-Age. */
const DEFAULT_MAX_AGE_SECONDS = PORTAL_SESSION_ABSOLUTE_SECONDS;

export {
  portalInstallmentStatusSchema,
  portalLoanDetailResponse,
  portalLoanListResponse,
  portalPaymentMethodSchema,
  portalSituationSchema,
  type PixChargeOption,
  type PixChargeResponse,
  type PortalInstallmentStatus,
  type PortalLoanDetailResponse,
  type PortalLoanListResponse,
  type PortalPixOptionsResponse,
  type PortalPaymentMethod,
  type PortalSituation,
} from "@pilla/schemas";

function baseUrl(): string {
  const url = process.env.PILLA_API_URL;
  if (!url) throw new Error("PILLA_API_URL não definida");
  return url.replace(/\/+$/, "");
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text === "") return null;
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return null;
  }
}

interface PortalRequest<T> {
  method?: "GET" | "POST" | "DELETE";
  path: string;
  body?: unknown;
  /** Token da sessão (valor do cookie `pilla_portal`), repassado à API no cabeçalho Cookie. */
  token?: string | undefined;
  schema?: z.ZodType<T>;
  /** Entrada por CPF: repassa o IP mesmo sem o opt-in da Cloudflare, para o limite por IP (RN-A04). */
  forwardClientIp?: boolean;
}

interface PortalResponse<T> {
  data: T;
  setCookies: readonly string[];
}

/** Como `apiFetch`, mas repassa o cookie do portal e devolve os `Set-Cookie` (a entrada precisa deles). */
async function portalFetch<T>(req: PortalRequest<T>): Promise<PortalResponse<T | null>> {
  const res = await fetch(`${baseUrl()}${req.path}`, {
    method: req.method ?? "GET",
    headers: {
      accept: "application/json, application/problem+json",
      ...(req.token === undefined ? {} : { cookie: `${PORTAL_COOKIE}=${req.token}` }),
      ...(req.forwardClientIp === true ? await forwardedForHeader() : await trustedClientIpHeader()),
      ...(req.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: req.body === undefined ? null : JSON.stringify(req.body),
    cache: "no-store",
  });
  const json = await readJson(res);
  if (!res.ok) throw parseProblem(res.status, json);
  const setCookies = res.headers.getSetCookie();
  if (req.schema === undefined) return { data: null, setCookies };
  const parsed = req.schema.safeParse(json);
  if (!parsed.success) throw new ApiProblem(res.status, null);
  return { data: parsed.data, setCookies };
}

export interface PortalSessionCookie {
  token: string;
  maxAgeSeconds: number;
}

/** Acha o cookie do portal entre os `Set-Cookie` da API; nulo se não veio. */
export function parsePortalSetCookie(setCookies: readonly string[]): PortalSessionCookie | null {
  for (const header of setCookies) {
    const [pair = "", ...attributes] = header.split(";").map((part) => part.trim());
    const separator = pair.indexOf("=");
    if (pair.slice(0, separator) !== PORTAL_COOKIE) continue;
    const token = pair.slice(separator + 1);
    if (token === "") continue;
    const maxAge = attributes
      .map((attribute) => /^max-age=(\d+)$/i.exec(attribute)?.[1])
      .find((value): value is string => value !== undefined);
    return { token, maxAgeSeconds: maxAge === undefined ? DEFAULT_MAX_AGE_SECONDS : Number(maxAge) };
  }
  return null;
}

/** POST /portal/session: só o CPF; devolve o cookie emitido pela API (204 sem corpo). */
export async function createPortalSession(cpf: string): Promise<PortalSessionCookie> {
  const body: PortalSessionRequest = { cpf: cpfSchema.parse(cpf) };
  const { setCookies } = await portalFetch({
    method: "POST",
    path: "/portal/session",
    body,
    forwardClientIp: true,
  });
  const cookie = parsePortalSetCookie(setCookies);
  if (cookie === null) throw new ApiProblem(500, null);
  return cookie;
}

/** DELETE /portal/session: idempotente, 204 mesmo sem sessão. */
export async function deletePortalSession(token: string | undefined): Promise<void> {
  await portalFetch({ method: "DELETE", path: "/portal/session", token });
}

/** GET /portal/loans: contratos da pessoa da sessão (RF-61). 401 chega como `ApiProblem`. */
export async function getPortalLoans(token: string | undefined): Promise<PortalLoanListResponse> {
  const { data } = await portalFetch({ path: "/portal/loans", token, schema: portalLoanListResponse });
  if (data === null) throw new ApiProblem(500, null);
  return data;
}

/** GET /portal/loans/{id}: detalhe de um contrato da pessoa da sessão (RF-62). 404 vale para "não é seu" também. */
export async function getPortalLoan(token: string | undefined, id: string): Promise<PortalLoanDetailResponse> {
  const { data } = await portalFetch({
    path: `/portal/loans/${encodeURIComponent(id)}`,
    token,
    schema: portalLoanDetailResponse,
  });
  if (data === null) throw new ApiProblem(500, null);
  return data;
}

/** GET /portal/loans/{id}/pix: opções de Pix e aviso em conferência (E18 D1). Lista vazia quando indisponível (D2). */
export async function getPortalPixOptions(
  token: string | undefined,
  loanId: string,
): Promise<PortalPixOptionsResponse> {
  const { data } = await portalFetch({
    path: `/portal/loans/${encodeURIComponent(loanId)}/pix`,
    token,
    schema: portalPixOptionsResponse,
  });
  if (data === null) throw new ApiProblem(500, null);
  return data;
}

/** POST /portal/loans/{id}/pix-charges: só a opção vai e o valor é do servidor (ADR-0018 item 1), salvo o reforço (ADR-0023 item 7). */
export async function createPortalPixCharge(
  token: string | undefined,
  loanId: string,
  option: PixChargeOption,
  amountCents?: number,
): Promise<PixChargeResponse> {
  const body: PixChargeRequest = amountCents === undefined ? { option } : { option, amountCents };
  const { data } = await portalFetch({
    method: "POST",
    path: `/portal/loans/${encodeURIComponent(loanId)}/pix-charges`,
    body,
    token,
    schema: pixChargeResponse,
  });
  if (data === null) throw new ApiProblem(500, null);
  return data;
}

/** POST /portal/pix-charges/{id}/notify: "Já paguei"; cria pagamento em conferência, sem mexer no saldo. */
export async function notifyPortalPixCharge(token: string | undefined, chargeId: string): Promise<PixNoticeResponse> {
  const { data } = await portalFetch({
    method: "POST",
    path: `/portal/pix-charges/${encodeURIComponent(chargeId)}/notify`,
    token,
    schema: pixNoticeResponse,
  });
  if (data === null) throw new ApiProblem(500, null);
  return data;
}
