"use client";

import type { ReactElement, ReactNode, SyntheticEvent } from "react";
import { useState, useTransition } from "react";
import type { AdminUserActionResult } from "@/app/(admin)/administradores/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Valor de um campo de texto do formulário. */
export function field(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

export type AdminUserFormDialogProps = {
  title: string;
  description: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (data: FormData) => Promise<AdminUserActionResult>;
  children: ReactNode;
};

/** Casca dos diálogos com formulário: envia, mostra o erro e fecha no sucesso. Montado só quando aberto. */
export function AdminUserFormDialog({
  title,
  description,
  submitLabel,
  onClose,
  onSubmit,
  children,
}: AdminUserFormDialogProps): ReactElement {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await onSubmit(data);
      if (result.ok) onClose();
      else setError(result.message);
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {children}
          {error !== null && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
