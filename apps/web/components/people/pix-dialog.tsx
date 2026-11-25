"use client";

import type { SyntheticEvent, ReactElement } from "react";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import { maskPixKey, pixKeyError, pixKeyToSend } from "./masks";
import type { CreatePixKeyRequest, PixKey, PixKeyType } from "@pilla/schemas";

type FieldErrors = Partial<Record<keyof CreatePixKeyRequest, string>>;

interface PixDialogProps {
  /** Present when editing; the dialog is mounted fresh (keyed) for each target. */
  initialData?: PixKey;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: CreatePixKeyRequest) => void;
  isSubmitting: boolean;
  /** Erro devolvido pela API no último envio (campo e/ou mensagem geral). */
  serverError?: { readonly message: string; readonly fieldErrors: Readonly<Record<string, string>> } | null;
}

const pixKeyTypes: readonly { value: PixKeyType; label: string }[] = [
  { value: "CPF", label: "CPF" },
  { value: "CNPJ", label: "CNPJ" },
  { value: "EMAIL", label: "E-mail" },
  { value: "PHONE", label: "Telefone" },
  { value: "RANDOM", label: "Chave aleatória" },
];

const pixKeyPlaceholder: Record<PixKeyType, string> = {
  CPF: "000.000.000-00",
  CNPJ: "00.000.000/0000-00",
  EMAIL: "nome@exemplo.com",
  PHONE: "(00) 00000-0000",
  RANDOM: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
};

function valueError(message: string | null): FieldErrors {
  return message === null ? {} : { value: message };
}

function isPixKeyType(value: string): value is PixKeyType {
  return pixKeyTypes.some((t) => t.value === value);
}

function errorProps(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message };
}

export function PixDialog({
  initialData,
  onOpenChange,
  onSubmit,
  isSubmitting,
  serverError,
}: PixDialogProps): ReactElement {
  const [type, setType] = useState<PixKeyType>(initialData?.type ?? "CPF");
  const [value, setValue] = useState(maskPixKey(initialData?.type ?? "CPF", initialData?.value ?? ""));
  const [isPrimary, setIsPrimary] = useState(initialData?.isPrimary ?? false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const validate = (): boolean => {
    const next: FieldErrors = {};
    if (!value.trim()) next.value = "Valor é obrigatório";
    else if (value.trim().length > 140) next.value = "Valor deve ter no máximo 140 caracteres";
    else {
      const problem = pixKeyError(type, value);
      if (problem !== null) next.value = problem;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const serverFields = serverError?.fieldErrors ?? {};
  const shown: Record<string, string | undefined> = { ...serverFields, ...errors };
  const generalMessage = serverError && Object.keys(serverFields).length === 0 ? serverError.message : null;

  const handleSubmit = (e: SyntheticEvent): void => {
    e.preventDefault();
    if (!validate()) return;
    onSubmit({ type, value: pixKeyToSend(type, value), isPrimary });
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{initialData ? "Editar chave PIX" : "Nova chave PIX"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FormField id="type" label="Tipo" {...errorProps(shown.type)}>
            <Select
              value={type}
              onValueChange={(v) => {
                if (isPixKeyType(v)) {
                  setType(v);
                  setValue(maskPixKey(v, value));
                  setErrors({});
                }
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Selecione o tipo" />
              </SelectTrigger>
              <SelectContent>
                {pixKeyTypes.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            id="value"
            label="Valor"
            description="Digite a chave do tipo escolhido; a máscara é aplicada sozinha. Aleatória: o código (UUID) gerado pelo banco."
            {...errorProps(shown.value)}
          >
            <Input
              value={value}
              onChange={(e) => {
                const masked = maskPixKey(type, e.target.value);
                setValue(masked);
                // Erro na hora quando a chave fixa já está completa; os demais tipos validam ao sair do campo e no envio.
                const fixedLength = type === "CPF" ? 11 : type === "CNPJ" ? 14 : 0;
                const complete = fixedLength > 0 && masked.replace(/\D/g, "").length === fixedLength;
                setErrors(complete ? valueError(pixKeyError(type, masked)) : {});
              }}
              onBlur={() => {
                if (value.trim() !== "") setErrors(valueError(pixKeyError(type, value)));
              }}
              placeholder={pixKeyPlaceholder[type]}
              maxLength={140}
            />
          </FormField>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isPrimary"
              checked={isPrimary}
              onChange={(e) => {
                setIsPrimary(e.target.checked);
              }}
              className="h-4 w-4 rounded border-input"
            />
            <label htmlFor="isPrimary" className="text-sm">
              Chave principal
            </label>
          </div>
          {generalMessage !== null && (
            <p role="alert" className="text-sm text-destructive">
              {generalMessage}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {initialData ? "Salvar" : "Adicionar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
