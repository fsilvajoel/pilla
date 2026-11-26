"use client";

import { useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { LoanDetailResponse } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { editLoanFormDefaults, toUpdateLoanRequest, type EditLoanFormValues } from "./edit-loan";
import type { LoanActionResult } from "./loan-actions";
import { DateField } from "@/components/shared/date-field";
import { FrequencySelect } from "@/components/shared/frequency-select";
import { validateMoney, validateRate, validateRequiredDate, validateWholeNumber } from "@/lib/decimal-input";

export type EditLoanFormProps = {
  readonly loan: LoanDetailResponse;
  readonly onUpdate: (id: string, version: number, input: unknown) => Promise<LoanActionResult>;
};

/** Edição do rascunho (E10-T21): PATCH parcial com `loan.version` em If-Match; volta ao detalhe ao salvar. */
export function EditLoanForm({ loan, onUpdate }: EditLoanFormProps): ReactElement {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<EditLoanFormValues>({ defaultValues: editLoanFormDefaults(loan), mode: "onTouched" });
  const single = loan.type === "SINGLE_PAYMENT";

  /** erro do campo: regra local (blur/submit) primeiro; senão o que a API devolveu para `apiName`. */
  function err(local: string | undefined, apiName: string): { error?: string } {
    const message = local ?? fieldErrors[apiName];
    return message === undefined ? {} : { error: message };
  }

  function onValid(values: EditLoanFormValues): void {
    setFormError(null);
    setFieldErrors({});
    let request: unknown;
    try {
      request = toUpdateLoanRequest(values, loan.type);
    } catch {
      setFormError("Confira os campos do contrato.");
      return;
    }
    startTransition(async () => {
      const result = await onUpdate(loan.id, loan.version, request);
      if (result.ok) {
        toast.success("Rascunho atualizado.");
        router.push(`/emprestimos/${loan.id}`);
        router.refresh();
        return;
      }
      setFieldErrors(result.fieldErrors);
      setFormError(result.message);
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
      <FormField id="amount" label="Valor emprestado" {...err(errors.amount?.message, "principalCents")}>
        <Input type="text" inputMode="decimal" {...register("amount", { validate: validateMoney })} />
      </FormField>
      <FormField
        id="monthlyRate"
        label="Taxa ao mês (%)"
        {...err(errors.monthlyRate?.message, "monthlyInterestRateBps")}
      >
        <Input type="text" inputMode="decimal" {...register("monthlyRate", { validate: validateRate })} />
      </FormField>
      {!single && (
        <FormField
          id="installmentCount"
          label="Nº de parcelas"
          {...err(errors.installmentCount?.message, "installmentCount")}
        >
          <Input
            type="text"
            inputMode="numeric"
            {...register("installmentCount", { validate: validateWholeNumber(1) })}
          />
        </FormField>
      )}
      <FormField id="frequency" label="Periodicidade" {...err(undefined, "frequency")}>
        <FrequencySelect {...register("frequency")} />
      </FormField>
      <FormField id="firstDueDate" label="1º vencimento" {...err(errors.firstDueDate?.message, "firstDueDate")}>
        <DateField {...register("firstDueDate", { validate: validateRequiredDate })} />
      </FormField>
      <FormField id="lateFee" label="Multa (%)" {...err(undefined, "lateFeeBps")}>
        <Input type="text" inputMode="decimal" {...register("lateFee")} />
      </FormField>
      <FormField id="lateInterest" label="Mora ao mês (%)" {...err(undefined, "lateInterestMonthlyBps")}>
        <Input type="text" inputMode="decimal" {...register("lateInterest")} />
      </FormField>
      <FormField
        id="gracePeriodDays"
        label="Carência (dias)"
        {...err(errors.gracePeriodDays?.message, "gracePeriodDays")}
      >
        <Input type="text" inputMode="numeric" {...register("gracePeriodDays", { validate: validateWholeNumber(0) })} />
      </FormField>
      <FormField
        id="internalNotes"
        label="Observações internas (vazio mantém as atuais)"
        {...err(undefined, "internalNotes")}
      >
        <Textarea {...register("internalNotes")} />
      </FormField>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Salvar"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            router.back();
          }}
        >
          Voltar
        </Button>
      </div>
    </form>
  );
}
