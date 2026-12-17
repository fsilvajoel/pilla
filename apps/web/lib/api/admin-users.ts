import {
  adminUserListResponse,
  adminUserResponse,
  type AdminUserListQuery,
  type AdminUserListResponse,
  type AdminUserResponse,
  type CreateAdminUserRequest,
  type ResetPasswordRequest,
  type UpdateAdminUserRequest,
} from "@pilla/schemas";
import { z } from "zod";
import { apiFetch } from "./client";

const resetPasswordResponse = z.object({ id: z.string() });

/** GET /admin-users?search=&active= (RF-80 a RF-83). */
export function listAdminUsers(query: AdminUserListQuery = {}): Promise<AdminUserListResponse> {
  return apiFetch({ path: "/admin-users", query: { ...query }, schema: adminUserListResponse });
}

/** POST /admin-users (RF-85). */
export function createAdminUser(body: CreateAdminUserRequest): Promise<AdminUserResponse> {
  return apiFetch({ method: "POST", path: "/admin-users", body, schema: adminUserResponse });
}

/** PATCH /admin-users/{id} (RF-86); `body.version` obrigatório. */
export function updateAdminUser(id: string, body: UpdateAdminUserRequest): Promise<AdminUserResponse> {
  return apiFetch({ method: "PATCH", path: `/admin-users/${encodeURIComponent(id)}`, body, schema: adminUserResponse });
}

/** POST /admin-users/{id}/reset-password (RF-88). */
export function resetAdminUserPassword(id: string, body: ResetPasswordRequest): Promise<{ id: string }> {
  const path = `/admin-users/${encodeURIComponent(id)}/reset-password`;
  return apiFetch({ method: "POST", path, body, schema: resetPasswordResponse });
}

/** PATCH /admin-users/{id}/activate | /deactivate (RF-89 a RF-92). */
export function setAdminUserActive(id: string, active: boolean, version: number): Promise<AdminUserResponse> {
  const path = `/admin-users/${encodeURIComponent(id)}/${active ? "activate" : "deactivate"}`;
  return apiFetch({ method: "PATCH", path, body: { version }, schema: adminUserResponse });
}
