"use client";

import { useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { AccountSummary, LoanDetailResponse, PersonSummary } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { editLoanFormDefaults, toAmendLoanRequest, toUpdateLoanRequest, type EditLoanFormValues } from "./edit-loan";
import { PersonCombobox } from "./person-combobox";
import type { LoanActionResult } from "./loan-actions";
import { DateField } from "@/components/shared/date-field";
import { FrequencySelect } from "@/components/shared/frequency-select";
import { validateRequiredDate, validateWholeNumber } from "@pilla/schemas";
import { MoneyField, moneyRule } from "@/components/shared/money-field";
import { PricingFields, pricingInstallmentRule, pricingRateRule } from "@/components/shared/pricing-fields";
import { impliedRateText } from "@/lib/simulation-form";
import {
  prepaymentEveryRule,
  prepaymentPositionsRule,
  referenceRateRule,
  scheduledMoneyRule,
  ScheduledPrepaymentFields,
} from "./scheduled-prepayment-fields";

/** Contrato ativo (ADR-0022): além do rascunho, cliente, data e conta do desembolso. */
export type AmendOptions = {
  /** conta atual do desembolso (GET /loans/{id}/amendment) */
  readonly accountId: string | null;
  readonly accounts: readonly AccountSummary[];
  readonly people: readonly PersonSummary[];
  readonly onSearch: (term: string) => Promise<readonly PersonSummary[]>;
};

export type EditLoanFormProps = {
  readonly loan: LoanDetailResponse;
  /** PATCH do rascunho ou, com `amend`, POST /amend do contrato ativo; os dois levam `loan.version` em If-Match. */
  readonly onUpdate: (id: string, version: number, input: unknown) => Promise<LoanActionResult>;
  readonly amend?: AmendOptions;
};

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

/**
 * Edição do rascunho (E10-T21) e, com `amend`, do contrato ativo sem pagamento (ADR-0022); volta ao detalhe ao
 * salvar.
 */
export function EditLoanForm({ loan, onUpdate, amend }: EditLoanFormProps): ReactElement {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [person, setPerson] = useState<PersonSummary | null>(null);
  const [accountId, setAccountId] = useState(amend?.accountId ?? "");
  const [disbursedAt, setDisbursedAt] = useState(loan.disbursedAt ?? "");
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<EditLoanFormValues>({ defaultValues: editLoanFormDefaults(loan), mode: "onTouched" });
  const watched = useWatch({ control });
  const single = loan.type === "SINGLE_PAYMENT";
  const scheduled = loan.type === "INSTALLMENT_SCHEDULED_PREPAYMENT";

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
      request =
        amend === undefined
          ? toUpdateLoanRequest(values, loan.type)
          : toAmendLoanRequest(values, loan.type, amend, { personId: person?.id ?? null, accountId, disbursedAt });
    } catch {
      setFormError("Confira os campos do contrato.");
      return;
    }
    startTransition(async () => {
      const result = await onUpdate(loan.id, loan.version, request);
      if (result.ok) {
        toast.success(amend === undefined ? "Rascunho atualizado." : "Contrato atualizado; parcelas e Caixa refeitos.");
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
      {amend !== undefined && (
        <>
          <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Este contrato já está ativo. Ao salvar, as parcelas são refeitas com as novas condições e o Caixa é
            ajustado: o desembolso anterior é estornado e um novo desembolso é lançado. O antes e o depois ficam na
            auditoria.
          </p>
          <PersonCombobox
            people={amend.people}
            selected={person}
            onSelect={setPerson}
            search={amend.onSearch}
            {...err(undefined, "personId")}
          />
          <p className="text-sm text-muted-foreground">
            {person === null ? `Cliente atual: ${loan.personName} (escolha outro só para trocar).` : ""}
          </p>
          <FormField id="disbursedAt" label="Data do desembolso" {...err(undefined, "disbursedAt")}>
            <DateField
              defaultValue={disbursedAt}
              onChange={(event) => {
                setDisbursedAt(event.target.value);
              }}
            />
          </FormField>
          <FormField id="accountId" label="Conta do desembolso" {...err(undefined, "accountId")}>
            <select
              className={selectClass}
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value);
              }}
            >
              {amend.accounts
                .filter((account) => account.active || account.id === amend.accountId)
                .map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
            </select>
          </FormField>
        </>
      )}
      <MoneyField
        id="amount"
        label="Valor emprestado"
        {...err(errors.amount?.message, "principalCents")}
        {...register("amount", moneyRule)}
      />
      {!scheduled && (
        <PricingFields
          ids={{ mode: "pricing", rate: "monthlyRate", installmentAmount: "installmentAmount" }}
          mode={watched.pricing}
          pricingProps={register("pricing")}
          rateProps={register("monthlyRate", pricingRateRule)}
          amountProps={register("installmentAmount", pricingInstallmentRule)}
          rateError={err(errors.monthlyRate?.message, "monthlyInterestRateBps").error}
          amountError={err(errors.installmentAmount?.message, "installmentAmountCents").error}
          impliedRate={impliedRateText({
            ...editLoanFormDefaults(loan),
            ...watched,
            ...(single ? { installmentCount: "1" } : {}),
          })}
        />
      )}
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
            fixed: err(errors.fixedInstallment?.message, "fixedInstallmentCents").error,
            amount: err(errors.prepaymentAmount?.message, "scheduledPrepaymentCents").error,
            every: err(errors.prepaymentEvery?.message, "prepaymentEveryPeriods").error,
            positions: err(errors.prepaymentPositions?.message, "prepaymentPositions").error,
          }}
        />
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
