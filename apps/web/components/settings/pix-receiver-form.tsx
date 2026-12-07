"use client";

import { useState, useTransition, type ReactElement, type SyntheticEvent } from "react";
import { toast } from "sonner";
import {
  PIX_RECEIVER_CITY_MAX,
  PIX_RECEIVER_KEY_MAX,
  PIX_RECEIVER_NAME_MAX,
  pixKeyTypeSchema,
  pixReceiverRequest,
  type PixKeyType,
  type PixReceiverResponse,
} from "@pilla/schemas";
import { maskPixKey, pixKeyPlaceholder, pixKeyToSend, pixKeyTypes } from "@/components/people/masks";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PixReceiverActionResult =
  | { readonly ok: true; readonly saved: PixReceiverResponse }
  | {
      readonly ok: false;
      readonly message: string;
      readonly fieldErrors: Readonly<Record<string, string>>;
    };

export type PixReceiverFormProps = {
  readonly initial: PixReceiverResponse;
  readonly onSave: (input: unknown, version: number) => Promise<PixReceiverActionResult>;
};

type Values = {
  readonly type: PixKeyType;
  readonly key: string;
  readonly receiverName: string;
  readonly city: string;
};

type FieldErrors = Readonly<Record<string, string>>;

function valuesOf({ receiver }: PixReceiverResponse): Values {
  if (receiver === null) return { type: "RANDOM", key: "", receiverName: "", city: "" };
  return { ...receiver, key: maskPixKey(receiver.type, receiver.key) };
}

function errorProp(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message };
}

/** Chave Pix de recebimento única do sistema (RF-67, ADR-0020): é ela que o portal usa no copia e cola. */
export function PixReceiverForm({ initial, onSave }: PixReceiverFormProps): ReactElement {
  const [pending, startTransition] = useTransition();
  const [stored, setStored] = useState(initial);
  const [values, setValues] = useState<Values>(() => valuesOf(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function change(changes: Partial<Values>): void {
    setValues((current) => ({ ...current, ...changes }));
    setSaved(false);
  }

  function submit(event: SyntheticEvent): void {
    event.preventDefault();
    setFormError(null);
    setSaved(false);
    const input = { ...values, key: pixKeyToSend(values.type, values.key) };
    const parsed = pixReceiverRequest.safeParse(input);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
      return;
    }
    setErrors({});
    startTransition(async () => {
      const result = await onSave(parsed.data, stored.version);
      if (result.ok) {
        setStored(result.saved);
        setValues(valuesOf(result.saved));
        setSaved(true);
        toast.success("Chave Pix salva.");
        return;
      }
      setErrors(result.fieldErrors);
      if (Object.keys(result.fieldErrors).length === 0) setFormError(result.message);
    });
  }

  return (
    <form noValidate className="flex max-w-xl flex-col gap-4" onSubmit={submit}>
      {stored.receiver === null && (
        <p role="note" className="rounded-md border border-destructive/50 p-3 text-sm">
          Nenhuma chave cadastrada: o portal do cliente não oferece pagamento por Pix.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        É a única chave que recebe os pagamentos do portal, de todos os contratos. A chave, o nome e a cidade aparecem
        no Pix copia e cola que o cliente vê; prefira uma chave aleatória, que não expõe documento, telefone ou e-mail.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="pixReceiverType">Tipo de chave</Label>
        <Select
          value={values.type}
          onValueChange={(value) => {
            const type = pixKeyTypeSchema.safeParse(value);
            if (!type.success) return;
            change({ type: type.data, key: "" });
            setErrors({});
          }}
        >
          <SelectTrigger id="pixReceiverType" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pixKeyTypes.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <FormField id="pixReceiverKey" label="Chave Pix" {...errorProp(errors.key)}>
        <Input
          value={values.key}
          onChange={(event) => {
            change({ key: maskPixKey(values.type, event.target.value) });
          }}
          placeholder={pixKeyPlaceholder[values.type]}
          maxLength={PIX_RECEIVER_KEY_MAX}
          autoComplete="off"
          spellCheck={false}
        />
      </FormField>
      <FormField
        id="pixReceiverName"
        label="Nome do recebedor"
        description={`Até ${String(PIX_RECEIVER_NAME_MAX)} caracteres; no Pix, os acentos são removidos.`}
        {...errorProp(errors.receiverName)}
      >
        <Input
          value={values.receiverName}
          onChange={(event) => {
            change({ receiverName: event.target.value });
          }}
          maxLength={PIX_RECEIVER_NAME_MAX}
          autoComplete="off"
        />
      </FormField>
      <FormField
        id="pixReceiverCity"
        label="Cidade do recebedor"
        description={`Até ${String(PIX_RECEIVER_CITY_MAX)} caracteres.`}
        {...errorProp(errors.city)}
      >
        <Input
          value={values.city}
          onChange={(event) => {
            change({ city: event.target.value });
          }}
          maxLength={PIX_RECEIVER_CITY_MAX}
          autoComplete="off"
        />
      </FormField>
      {formError !== null && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-muted-foreground">
          Chave Pix salva.
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Salvar chave Pix"}
        </Button>
      </div>
    </form>
  );
}
