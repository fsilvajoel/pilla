"use client";

import { useState, useTransition, type ChangeEvent, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { PersonSummary } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PersonActionResult } from "@/lib/people-action-result";
import {
  checkCreateRequest,
  checkUpdateRequest,
  emptyPersonFormValues,
  toCreateBody,
  toUpdateBody,
  type PersonFormValues,
} from "./person-form-request";
import { cpfError, maskCpf, maskPhone, phoneError } from "./masks";
import { ReferrerPicker } from "./referrer-picker";
import { DateField } from "@/components/shared/date-field";

const FIELDS = Object.keys(emptyPersonFormValues).filter(isField);

function isField(name: string): name is keyof PersonFormValues {
  return name in emptyPersonFormValues;
}

function maskedDefaults(values: PersonFormValues): PersonFormValues {
  return { ...values, cpf: maskCpf(values.cpf), phone: maskPhone(values.phone) };
}

function errorProp(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message };
}

export type PersonFormProps = {
  /** "create": cadastro com indicador; "edit": edição com controle de versão (indicador não muda). */
  mode: "create" | "edit";
  initialValues?: PersonFormValues;
  /** pessoa já indicadora (somente leitura na edição, escolhível no cadastro) */
  referrer?: PersonSummary | null;
  /** só na edição */
  personId?: string;
  version?: number;
  onCreate?: (input: unknown) => Promise<PersonActionResult>;
  onUpdate?: (id: string, input: unknown) => Promise<PersonActionResult>;
  onSearch: (term: string) => Promise<readonly PersonSummary[]>;
};

/** Formulário de pessoa (RF-01, RF-03): valida com os schemas da API e grava por Server Action. */
export function PersonForm(props: PersonFormProps): ReactElement {
  const { mode, personId, version } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [referrer, setReferrer] = useState<PersonSummary | null>(props.referrer ?? null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<PersonFormValues>({ defaultValues: maskedDefaults(props.initialValues ?? emptyPersonFormValues) });

  /** Aplica a máscara ao que foi digitado e mostra o erro na hora (CPF ao completar 11 dígitos). */
  function liveCheck(field: "cpf" | "phone", error: string | null): void {
    if (error === null) clearErrors(field);
    else setError(field, { message: error });
  }

  function showFieldErrors(fieldErrors: Readonly<Record<string, string>>): void {
    for (const [field, message] of Object.entries(fieldErrors)) {
      const key = FIELDS.find((name) => name === field);
      if (key) setError(key, { message });
    }
  }

  function onValid(raw: PersonFormValues): void {
    setFormError(null);
    const values: PersonFormValues = { ...raw, referredById: referrer?.id ?? "" };
    const isEdit = mode === "edit" && personId !== undefined && version !== undefined;
    const body = isEdit ? toUpdateBody(values, version) : toCreateBody(values);
    const check = isEdit ? checkUpdateRequest(body) : checkCreateRequest(body);
    if (!check.ok) {
      showFieldErrors(check.fieldErrors);
      setFormError("Confira os campos do cadastro.");
      return;
    }
    startTransition(async () => {
      const result = isEdit ? await props.onUpdate?.(personId, body) : await props.onCreate?.(body);
      if (!result) return;
      if (result.ok) {
        toast.success(isEdit ? "Pessoa atualizada." : "Pessoa cadastrada.");
        router.push(`/pessoas/${result.id}`);
        return;
      }
      showFieldErrors(result.fieldErrors);
      if (result.code === "DUPLICATE_CPF") {
        setError("cpf", { message: result.message });
      } else if (result.code === "VERSION_CONFLICT") {
        toast.error("Esta pessoa foi alterada por outra pessoa. Recarregue a página e tente de novo.");
      } else {
        setFormError(result.message);
      }
    });
  }

  return (
    <form
      noValidate
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
    >
      <FormField id="fullName" label="Nome completo" {...errorProp(errors.fullName?.message)}>
        <Input type="text" autoComplete="off" {...register("fullName")} />
      </FormField>
      <FormField id="cpf" label="CPF" description="Opcional" {...errorProp(errors.cpf?.message)}>
        <Input
          type="text"
          inputMode="numeric"
          placeholder="000.000.000-00"
          {...register("cpf", {
            onChange: (event: ChangeEvent<HTMLInputElement>) => {
              event.target.value = maskCpf(event.target.value);
              const complete = event.target.value.replace(/\D/g, "").length === 11;
              liveCheck("cpf", complete ? cpfError(event.target.value) : null);
            },
          })}
        />
      </FormField>
      <FormField id="phone" label="Telefone" {...errorProp(errors.phone?.message)} description="DDD e número">
        <Input
          type="tel"
          inputMode="numeric"
          placeholder="(00) 00000-0000"
          {...register("phone", {
            onChange: (event: ChangeEvent<HTMLInputElement>) => {
              event.target.value = maskPhone(event.target.value);
              const digits = event.target.value.replace(/\D/g, "");
              liveCheck("phone", digits.length >= 10 ? phoneError(event.target.value) : null);
            },
          })}
        />
      </FormField>
      <FormField id="email" label="E-mail" description="Opcional" {...errorProp(errors.email?.message)}>
        <Input type="email" {...register("email")} />
      </FormField>
      <FormField id="birthDate" label="Nascimento" {...errorProp(errors.birthDate?.message)}>
        <DateField {...register("birthDate")} />
      </FormField>
      {mode === "create" ? (
        <ReferrerPicker selected={referrer} onSelect={setReferrer} search={props.onSearch} />
      ) : (
        referrer && (
          <p className="text-sm text-muted-foreground">Indicado por {referrer.fullName} (não muda após o cadastro).</p>
        )
      )}
      <FormField id="notes" label="Observações" {...errorProp(errors.notes?.message)}>
        <Textarea {...register("notes")} />
      </FormField>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : mode === "create" ? "Cadastrar" : "Salvar"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            router.back();
          }}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
