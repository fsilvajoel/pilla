"use client";

import type { AdminUserResponse } from "@pilla/schemas";
import type { ReactElement } from "react";
import { resetAdminUserPasswordAction } from "@/app/(admin)/administradores/actions";
import { AdminUserFormDialog, field } from "./admin-user-form-dialog";
import { PASSWORD_MISMATCH, PasswordFields } from "./password-fields";

/** Redefinição da senha de outro administrador (RF-88). */
export function ResetPasswordDialog({ user, onClose }: { user: AdminUserResponse; onClose: () => void }): ReactElement {
  return (
    <AdminUserFormDialog
      title="Redefinir senha"
      description={`Defina uma nova senha para "${user.username}".`}
      submitLabel="Redefinir senha"
      onClose={onClose}
      onSubmit={(data) => {
        const password = field(data, "password");
        if (password !== field(data, "confirmPassword")) {
          return Promise.resolve({ ok: false, message: PASSWORD_MISMATCH });
        }
        return resetAdminUserPasswordAction(user.id, { password, version: user.version });
      }}
    >
      <PasswordFields />
    </AdminUserFormDialog>
  );
}
