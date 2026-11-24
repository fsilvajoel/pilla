import {
  portalAccessRequest,
  portalAccessResponse,
  type PortalAccessRequest,
  type PortalAccessResponse,
} from "@pilla/schemas";
import { apiFetch } from "./client";

export { portalAccessResponse, type PortalAccessResponse } from "@pilla/schemas";

/** GET /portal-access/{personId}: estado do acesso da pessoa ao portal (RF-60). */
export function getPortalAccess(personId: string): Promise<PortalAccessResponse> {
  return apiFetch({ path: `/portal-access/${personId}`, schema: portalAccessResponse });
}

/** PUT /portal-access/{personId}: liga ou desliga o acesso (só ADMIN, D13). */
export function setPortalAccess(personId: string, enabled: boolean): Promise<PortalAccessResponse> {
  const body: PortalAccessRequest = portalAccessRequest.parse({ enabled });
  return apiFetch({ method: "PUT", path: `/portal-access/${personId}`, body, schema: portalAccessResponse });
}
