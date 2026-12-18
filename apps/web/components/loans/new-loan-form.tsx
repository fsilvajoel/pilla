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
import { validateRequiredDate, validateWholeNumber } from "@pilla/schemas";
import { MoneyField, moneyRule } from "@/components/shared/money-field";
import { RateField, rateRule } from "@/components/shared/rate-field";
import { PricingFields, pricingInstallmentRule, pricingRateRule } from "@/components/shared/pricing-fields";
import { impliedRateText } from "@/lib/simulation-form";
import { describeNewLoanError, newLoanFormDefaults, toCreateLoanRequest, type NewLoanFormValues } from "@/lib/new-loan";
import type { LoanActionResult } from "./loan-actions";
import { FirstDueDateField } from "@/components/shared/first-due-date-field";
import { FrequencySelect } from "@/components/shared/frequency-select";
import {
  prepaymentEveryRule,
  prepaymentPositionsRule,
  referenceRateRule,
  scheduledMoneyRule,
  ScheduledPrepaymentFields,
} from "./scheduled-prepayment-fields";

export type NewLoanFormProps = {
  readonly people: readonly PersonSummary[];
  /** cliente já escolhido, quando o ADMIN vem da ficha da pessoa */
  readonly initialPerson?: PersonSummary | null;
  readonly defaults: DefaultTermsResponse;
  readonly onCreate: (input: unknown) => Promise<LoanActionResult>;
  readonly onSearch: (term: string) => Promise<readonly PersonSummary[]>;
};

function errorProp(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message };
}

/** Novo contrato (RF-11, RF-41): encargos vêm do padrão da API; grava por Server Action e abre o detalhe. */
export function NewLoanForm({
  people,
  initialPerson = null,
  defaults,
  onCreate,
  onSearch,
}: NewLoanFormProps): ReactElement {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [person, setPerson] = useState<PersonSummary | null>(initialPerson);
  const [personError, setPersonError] = useState<string | undefined>(undefined);
  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<NewLoanFormValues>({
    defaultValues: newLoanFormDefaults(defaults),
    mode: "onTouched",
  });
  const firstDueDate = useWatch({ control, name: "firstDueDate" });
  const watched = useWatch({ control });
  const openEnded = watched.type === "INTEREST_ONLY";
  const scheduled = watched.type === "INSTALLMENT_SCHEDULED_PREPAYMENT";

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
      <MoneyField
        id="amount"
        label="Valor emprestado"
        error={errors.amount?.message}
        {...register("amount", moneyRule)}
      />
      <FormField id="type" label="Modalidade">
        <select className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm" {...register("type")}>
          <option value="INSTALLMENT">Parcelado</option>
          <option value="INTEREST_ONLY">Juros mensais com reforço</option>
          <option value="INSTALLMENT_SCHEDULED_PREPAYMENT">Parcelado com reforços programados</option>
        </select>
      </FormField>
      {openEnded ? (
        // juros mensais valem sempre pela taxa; a parcela deles é a fixa (RFC-006)
        <RateField
          id="monthlyRate"
          label="Taxa ao mês (%)"
          error={errors.monthlyRate?.message}
          {...register("monthlyRate", rateRule)}
        />
      ) : scheduled ? null : (
        // a taxa equivalente do reforço programado é calculada (RN-CP10), não digitada
        <PricingFields
          ids={{ mode: "pricing", rate: "monthlyRate", installmentAmount: "installmentAmount" }}
          mode={watched.pricing}
          pricingProps={register("pricing")}
          rateProps={register("monthlyRate", pricingRateRule)}
          amountProps={register("installmentAmount", pricingInstallmentRule)}
          rateError={errors.monthlyRate?.message}
          amountError={errors.installmentAmount?.message}
          impliedRate={impliedRateText({ ...newLoanFormDefaults(defaults), ...watched })}
        />
      )}
      {openEnded ? (
        <>
          <MoneyField
            id="fixedInstallment"
            label="Parcela fixa do mês"
            error={errors.fixedInstallment?.message}
            {...register("fixedInstallment", moneyRule)}
          />
          <FormField id="interestBase" label="Base dos juros">
            <select
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              {...register("interestBase")}
            >
              <option value="CURRENT_BALANCE">A: saldo atual (reforço reduz os juros)</option>
              <option value="BASE_DEBT">B: dívida base (juros fixos)</option>
            </select>
          </FormField>
        </>
      ) : (
        <>
          <FormField id="installmentCount" label="Nº de parcelas" error={errors.installmentCount?.message}>
            <Input
              type="text"
              inputMode="numeric"
              {...register("installmentCount", { validate: validateWholeNumber(1) })}
            />
          </FormField>
          {scheduled && (
            <ScheduledPrepaymentFields
              idPrefix="scheduled"
              mode={watched.prepaymentMode}
              fixedProps={register("fixedInstallment", scheduledMoneyRule)}
              amountProps={register("prepaymentAmount", scheduledMoneyRule)}
              modeProps={register("prepaymentMode")}
              everyProps={register("prepaymentEvery", prepaymentEveryRule)}
              positionsProps={register("prepaymentPositions", prepaymentPositionsRule)}
              referenceProps={register("referenceRate", referenceRateRule)}
              errors={{
                fixed: errors.fixedInstallment?.message,
                amount: errors.prepaymentAmount?.message,
                every: errors.prepaymentEvery?.message,
                positions: errors.prepaymentPositions?.message,
              }}
            />
          )}
        </>
      )}
      <FormField id="frequency" label="Periodicidade">
        <FrequencySelect {...register("frequency")} />
      </FormField>
      <FormField id="firstDueDate" label="1º vencimento" error={errors.firstDueDate?.message}>
        <FirstDueDateField
          {...register("firstDueDate", { validate: validateRequiredDate })}
          value={firstDueDate}
          onSuggest={(iso) => {
            setValue("firstDueDate", iso, { shouldValidate: true, shouldTouch: true });
          }}
        />
      </FormField>
      <FormField id="lateFee" label="Multa (%)">
        <Input type="text" inputMode="decimal" {...register("lateFee")} />
      </FormField>
      <FormField id="lateInterest" label="Mora ao mês (%)">
        <Input type="text" inputMode="decimal" {...register("lateInterest")} />
      </FormField>
      <FormField id="gracePeriodDays" label="Carência (dias)" error={errors.gracePeriodDays?.message}>
        <Input type="text" inputMode="numeric" {...register("gracePeriodDays", { validate: validateWholeNumber(0) })} />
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
