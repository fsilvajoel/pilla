"use client";

import { useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { DefaultTermsResponse, PersonSummary } from "@pilla/schemas";
import { PersonCombobox } from "./person-combobox";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { firstDueDateSuggestion } from "@/lib/business-days";
import { todayInBrt } from "@/lib/today";
import { describeNewLoanError, newLoanFormDefaults, toCreateLoanRequest, type NewLoanFormValues } from "@/lib/new-loan";
import type { LoanActionResult } from "./loan-actions";
import { DateField } from "@/components/shared/date-field";

export type NewLoanFormProps = {
  readonly people: readonly PersonSummary[];
  readonly defaults: DefaultTermsResponse;
  readonly onCreate: (input: unknown) => Promise<LoanActionResult>;
  readonly onSearch: (term: string) => Promise<readonly PersonSummary[]>;
};

const FREQUENCIES: readonly { readonly value: NewLoanFormValues["frequency"]; readonly label: string }[] = [
  { value: "WEEKLY", label: "Semanal" },
  { value: "BIWEEKLY", label: "Quinzenal" },
  { value: "MONTHLY", label: "Mensal" },
  { value: "BIMONTHLY", label: "Bimestral" },
];

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

function errorProp(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message };
}

/** Novo contrato (RF-11, RF-41): encargos vêm do padrão da API; grava por Server Action e abre o detalhe. */
export function NewLoanForm({ people, defaults, onCreate, onSearch }: NewLoanFormProps): ReactElement {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [person, setPerson] = useState<PersonSummary | null>(null);
  const [personError, setPersonError] = useState<string | undefined>(undefined);
  const { register, handleSubmit, setValue, control } = useForm<NewLoanFormValues>({
    defaultValues: newLoanFormDefaults(defaults),
  });
  const firstDueDate = useWatch({ control, name: "firstDueDate" });

  function onValid(values: NewLoanFormValues): void {
    setFormError(null);
    if (person === null) {
      setPersonError("Escolha o cliente.");
      return;
    }
    setPersonError(undefined);
    let request: unknown;
    try {
      request = toCreateLoanRequest({ ...values, personId: person.id });
    } catch (error) {
      setFormError(describeNewLoanError(error));
      return;
    }
    startTransition(async () => {
      const result = await onCreate(request);
      if (result.ok) {
        toast.success("Contrato criado em rascunho.");
        if (result.activeLoansCount !== undefined && result.activeLoansCount > 0) {
          toast.warning(`Esta pessoa já tem ${String(result.activeLoansCount)} contrato(s) em andamento.`);
        }
        router.push(`/emprestimos/${result.id}`);
        return;
      }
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
      <PersonCombobox
        people={people}
        selected={person}
        onSelect={setPerson}
        search={onSearch}
        {...errorProp(personError)}
      />
      <FormField id="amount" label="Valor emprestado">
        <Input type="text" inputMode="decimal" {...register("amount")} />
      </FormField>
      <FormField id="monthlyRate" label="Taxa ao mês (%)">
        <Input type="text" inputMode="decimal" {...register("monthlyRate")} />
      </FormField>
      <FormField id="installmentCount" label="Nº de parcelas">
        <Input type="text" inputMode="numeric" {...register("installmentCount")} />
      </FormField>
      <FormField id="frequency" label="Periodicidade">
        <select className={selectClass} {...register("frequency")}>
          {FREQUENCIES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="firstDueDate" label="1º vencimento">
        <div className="flex items-center gap-2">
          <DateField {...register("firstDueDate")} value={firstDueDate} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setValue("firstDueDate", firstDueDateSuggestion(todayInBrt(new Date())));
            }}
          >
            D+30
          </Button>
        </div>
      </FormField>
      <FormField id="lateFee" label="Multa (%)">
        <Input type="text" inputMode="decimal" {...register("lateFee")} />
      </FormField>
      <FormField id="lateInterest" label="Mora ao mês (%)">
        <Input type="text" inputMode="decimal" {...register("lateInterest")} />
      </FormField>
      <FormField id="gracePeriodDays" label="Carência (dias)">
        <Input type="text" inputMode="numeric" {...register("gracePeriodDays")} />
      </FormField>
      <FormField id="internalNotes" label="Observações internas">
        <Textarea {...register("internalNotes")} />
      </FormField>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Criando…" : "Criar contrato"}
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
