import { z } from "zod";
import { idSchema, instantSchema } from "../../common";

/** Query de listagem de administradores (sem paginação: poucos registros). */
export const adminUserListQuery = z.strictObject({
  search: z.string().trim().min(1).max(100).optional(),
  active: z.enum(["true", "false"]).optional(),
});

export type AdminUserListQuery = z.infer<typeof adminUserListQuery>;

/** Corpo de POST /admin-users: cria conta com login e senha inicial. */
export const createAdminUserRequest = z.strictObject({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(6).max(200),
});

export type CreateAdminUserRequest = z.infer<typeof createAdminUserRequest>;

/** Corpo de PATCH /admin-users/{id}: altera o login com controle de versão. */
export const updateAdminUserRequest = z.strictObject({
  username: z.string().trim().min(1).max(100),
  version: z.int().nonnegative(),
});

export type UpdateAdminUserRequest = z.infer<typeof updateAdminUserRequest>;

/** Corpo de POST /admin-users/{id}/reset-password: redefine a senha de outro admin. */
export const resetPasswordRequest = z.strictObject({
  password: z.string().min(6).max(200),
  version: z.int().nonnegative(),
});

export type ResetPasswordRequest = z.infer<typeof resetPasswordRequest>;

/** Corpo de PATCH /admin-users/{id}/activate e /deactivate: controle de versão. */
export const activateDeactivateRequest = z.strictObject({
  version: z.int().nonnegative(),
});

export type ActivateDeactivateRequest = z.infer<typeof activateDeactivateRequest>;

/** Resposta de consulta de administrador: nunca inclui senha nem hash. */
export const adminUserResponse = z.strictObject({
  id: idSchema,
  username: z.string().min(1).max(100),
  active: z.boolean(),
  createdAt: instantSchema,
  lastLoginAt: instantSchema.nullable(),
  version: z.int().nonnegative(),
});

export type AdminUserResponse = z.infer<typeof adminUserResponse>;

/** Resposta de listagem de administradores. */
export const adminUserListResponse = z.strictObject({
  items: z.array(adminUserResponse),
});

export type AdminUserListResponse = z.infer<typeof adminUserListResponse>;
