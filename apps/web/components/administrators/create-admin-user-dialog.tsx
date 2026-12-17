"use client";

import { Plus } from "lucide-react";
import type { ReactElement } from "react";
import { useState } from "react";
import { createAdminUserAction } from "@/app/(admin)/administradores/actions";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminUserFormDialog, field } from "./admin-user-form-dialog";
import { PASSWORD_MISMATCH, PasswordFields } from "./password-fields";

/** Botão e diálogo de cadastro (RF-85). */
export function CreateAdminUserDialog(): ReactElement {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Plus aria-hidden="true" />
        Novo administrador
      </Button>
      {open && (
        <AdminUserFormDialog
          title="Novo administrador"
          description="Crie uma conta com login e senha iniciais."
          submitLabel="Salvar"
          onClose={() => {
            setOpen(false);
          }}
          onSubmit={(data) => {
            const password = field(data, "password");
            if (password !== field(data, "confirmPassword")) {
              return Promise.resolve({ ok: false, message: PASSWORD_MISMATCH });
            }
            return createAdminUserAction({ username: field(data, "username"), password });
          }}
        >
          <FormField id="username" label="Login">
            <Input name="username" autoComplete="off" required maxLength={100} />
          </FormField>
          <PasswordFields />
        </AdminUserFormDialog>
      )}
    </>
  );
}
