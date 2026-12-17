"use client";

import type { AdminUserResponse } from "@pilla/schemas";
import type { ReactElement } from "react";
import { updateAdminUserAction } from "@/app/(admin)/administradores/actions";
import { FormField } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";
import { AdminUserFormDialog, field } from "./admin-user-form-dialog";

/** Edição de login (RF-86). */
export function EditAdminUserDialog({ user, onClose }: { user: AdminUserResponse; onClose: () => void }): ReactElement {
  return (
    <AdminUserFormDialog
      title="Editar login"
      description={`Altere o login de "${user.username}".`}
      submitLabel="Salvar"
      onClose={onClose}
      onSubmit={(data) => updateAdminUserAction(user.id, { username: field(data, "username"), version: user.version })}
    >
      <FormField id="username" label="Novo login">
        <Input name="username" autoComplete="off" defaultValue={user.username} required maxLength={100} />
      </FormField>
    </AdminUserFormDialog>
  );
}
