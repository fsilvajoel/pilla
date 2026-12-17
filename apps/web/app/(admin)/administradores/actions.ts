"use server";

import {
  activateDeactivateRequest,
  createAdminUserRequest,
  idSchema,
  resetPasswordRequest,
  updateAdminUserRequest,
} from "@pilla/schemas";
import { revalidatePath } from "next/cache";
import { createAdminUser, resetAdminUserPassword, setAdminUserActive, updateAdminUser } from "@/lib/api/admin-users";
import { toActionError } from "@/lib/people-action-result";

export type AdminUserActionResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

const INVALID: AdminUserActionResult = { ok: false, message: "Confira os campos." };

async function run(call: () => Promise<unknown>): Promise<AdminUserActionResult> {
  try {
    await call();
  } catch (error) {
    return { ok: false, message: toActionError(error).message };
  }
  revalidatePath("/administradores");
  return { ok: true };
}

/** Cadastra um administrador (RF-85). A entrada é revalidada aqui com o schema da API. */
export async function createAdminUserAction(input: unknown): Promise<AdminUserActionResult> {
  const body = createAdminUserRequest.safeParse(input);
  if (!body.success) return INVALID;
  return run(() => createAdminUser(body.data));
}

/** Altera o login (RF-86). */
export async function updateAdminUserAction(id: string, input: unknown): Promise<AdminUserActionResult> {
  const key = idSchema.safeParse(id);
  const body = updateAdminUserRequest.safeParse(input);
  if (!key.success || !body.success) return INVALID;
  return run(() => updateAdminUser(key.data, body.data));
}

/** Redefine a senha de outra conta (RF-88). */
export async function resetAdminUserPasswordAction(id: string, input: unknown): Promise<AdminUserActionResult> {
  const key = idSchema.safeParse(id);
  const body = resetPasswordRequest.safeParse(input);
  if (!key.success || !body.success) return INVALID;
  return run(() => resetAdminUserPassword(key.data, body.data));
}

/** Ativa ou desativa a conta (RF-89 a RF-92). */
export async function setAdminUserActiveAction(
  id: string,
  active: boolean,
  version: number,
): Promise<AdminUserActionResult> {
  const key = idSchema.safeParse(id);
  const body = activateDeactivateRequest.safeParse({ version });
  if (!key.success || !body.success) return INVALID;
  return run(() => setAdminUserActive(key.data, active, body.data.version));
}
