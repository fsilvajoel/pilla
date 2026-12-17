"use client";

import type { AdminUserResponse } from "@pilla/schemas";
import { Edit2, ShieldAlert } from "lucide-react";
import type { ReactElement } from "react";
import { useState, useTransition } from "react";
import { setAdminUserActiveAction } from "@/app/(admin)/administradores/actions";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EditAdminUserDialog } from "./edit-admin-user-dialog";
import { ResetPasswordDialog } from "./reset-password-dialog";

type Selection = { readonly action: "edit" | "reset" | "toggle"; readonly user: AdminUserResponse };

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/** Tabela de administradores com editar, redefinir senha, ativar e desativar. */
export function AdministratorsTable({ items }: { items: readonly AdminUserResponse[] }): ReactElement {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const close = (): void => {
    setSelection(null);
  };
  const open = (action: Selection["action"], user: AdminUserResponse): void => {
    setError(null);
    setSelection({ action, user });
  };
  const toggle = (user: AdminUserResponse): void => {
    startTransition(async () => {
      const result = await setAdminUserActiveAction(user.id, !user.active, user.version);
      if (!result.ok) setError(result.message);
    });
  };

  const columns: readonly DataTableColumn<AdminUserResponse>[] = [
    { key: "username", header: "Login", cell: (user) => <span className="font-medium">{user.username}</span> },
    {
      key: "active",
      header: "Estado",
      cell: (user) => (
        <Badge variant={user.active ? "default" : "secondary"}>{user.active ? "Ativo" : "Inativo"}</Badge>
      ),
    },
    { key: "createdAt", header: "Criado em", cell: (user) => formatDate(user.createdAt) },
    {
      key: "lastLoginAt",
      header: "Último acesso",
      cell: (user) => (user.lastLoginAt === null ? "—" : formatDate(user.lastLoginAt)),
    },
    {
      key: "actions",
      header: "Ações",
      cell: (user) => (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label={`Editar login de ${user.username}`}
            onClick={() => {
              open("edit", user);
            }}
          >
            <Edit2 aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label={`Redefinir senha de ${user.username}`}
            onClick={() => {
              open("reset", user);
            }}
          >
            <ShieldAlert aria-hidden="true" />
          </Button>
          <Button
            variant={user.active ? "destructive" : "outline"}
            size="sm"
            disabled={pending}
            onClick={() => {
              open("toggle", user);
            }}
          >
            {user.active ? "Desativar" : "Ativar"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      {error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="rounded-md border">
        <DataTable
          columns={columns}
          rows={items}
          getRowKey={(user) => user.id}
          emptyText="Nenhum administrador encontrado."
        />
      </div>
      {selection?.action === "edit" && <EditAdminUserDialog user={selection.user} onClose={close} />}
      {selection?.action === "reset" && <ResetPasswordDialog user={selection.user} onClose={close} />}
      {selection?.action === "toggle" && (
        <ConfirmDialog
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) close();
          }}
          title={selection.user.active ? "Desativar administrador" : "Reativar administrador"}
          description={
            selection.user.active
              ? `Desativar "${selection.user.username}"? As sessões da conta serão encerradas e ela não poderá mais entrar. O histórico é mantido.`
              : `Reativar "${selection.user.username}"? A conta poderá entrar novamente.`
          }
          confirmLabel={selection.user.active ? "Desativar" : "Reativar"}
          cancelLabel="Cancelar"
          destructive={selection.user.active}
          onConfirm={() => {
            toggle(selection.user);
          }}
        />
      )}
    </div>
  );
}
