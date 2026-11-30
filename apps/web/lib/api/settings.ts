import {
  defaultTermsResponse,
  pixReceiverResponse,
  type DefaultTermsResponse,
  type PixReceiverRequest,
  type PixReceiverResponse,
  type UpdateDefaultTermsRequest,
} from "@pilla/schemas";
import { apiFetch } from "./client";

/** GET /settings/default-terms: parâmetros padrão vigentes (RF-40). */
export function getDefaultTerms(): Promise<DefaultTermsResponse> {
  return apiFetch({ path: "/settings/default-terms", schema: defaultTermsResponse });
}

/** PUT /settings/default-terms: nova vigência; só vale para contratos criados depois (E13 D5, D6). */
export function updateDefaultTerms(body: UpdateDefaultTermsRequest): Promise<DefaultTermsResponse> {
  return apiFetch({ method: "PUT", path: "/settings/default-terms", body, schema: defaultTermsResponse });
}

/** GET /settings/pix-key: chave Pix de recebimento do sistema (RF-67, ADR-0020); `receiver` nulo se não há. */
export function getPixReceiver(): Promise<PixReceiverResponse> {
  return apiFetch({ path: "/settings/pix-key", schema: pixReceiverResponse });
}

/** PUT /settings/pix-key: cadastra ou troca a chave; `version` é a lida (0 antes do primeiro cadastro). */
export function savePixReceiver(body: PixReceiverRequest, version: number): Promise<PixReceiverResponse> {
  return apiFetch({
    method: "PUT",
    path: "/settings/pix-key",
    body,
    headers: { "if-match": String(version) },
    schema: pixReceiverResponse,
  });
}
