import type { ComponentProps, ReactElement } from "react";
import { validateMoney, validateRate } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { MoneyField } from "@/components/shared/money-field";
import { RateField } from "@/components/shared/rate-field";
import { Input } from "@/components/ui/input";
import { validateEveryPeriods } from "@/lib/prepayment-positions";
import type { PrepaymentMode, SimulationFormValues } from "@/lib/simulation-form";

const SCHEDULED = "INSTALLMENT_SCHEDULED_PREPAYMENT";

/** Valor em reais obrigatório (parcela fixa e reforço); o campo só existe na modalidade do reforço programado. */
export const scheduledMoneyRule = {
  validate: (value: string | undefined) => validateMoney(value ?? ""),
};

/** "A cada N meses": só vale quando a modalidade é a do reforço programado e o modo é "a cada N". */
export const prepaymentEveryRule = {
  validate: (value: string | undefined, form: SimulationFormValues) =>
    form.type !== SCHEDULED ||
    form.prepaymentMode === "POSITIONS" ||
    validateEveryPeriods(value ?? "", form.installmentCount),
};

/** Taxa de referência é opcional: vazia passa, preenchida segue a regra de taxa. */
export const referenceRateRule = {
  validate: (value: string | undefined) => value === undefined || value.trim() === "" || validateRate(value),
};

export type ScheduledPrepaymentFieldsProps = {
  /** prefixo dos ids (a simulação e o novo contrato usam ids diferentes) */
  readonly idPrefix: string;
  readonly mode: PrepaymentMode | undefined;
  /** retornos de `register(...)` de cada campo */
  readonly fixedProps: Omit<ComponentProps<"input">, "id">;
  readonly amountProps: Omit<ComponentProps<"input">, "id">;
  readonly everyProps: Omit<ComponentProps<"input">, "id">;
  readonly referenceProps: Omit<ComponentProps<"input">, "id">;
  readonly errors: {
    readonly fixed?: string | undefined;
    readonly amount?: string | undefined;
    readonly every?: string | undefined;
  };
};

/**
 * Campos de "Parcelado com reforços programados" (PRD-005 RF-200, RFC-009 §3.6): parcela fixa, valor do reforço e
 * a periodicidade dele ("a cada N meses"; contrato antigo com lista de meses só mostra um aviso). Sem taxa ao mês: a taxa equivalente é calculada.
 */
export function ScheduledPrepaymentFields({
  idPrefix,
  mode,
  fixedProps,
  amountProps,
  everyProps,
  referenceProps,
  errors,
}: ScheduledPrepaymentFieldsProps): ReactElement {
  const listOnly = mode === "POSITIONS";
  return (
    <>
      <MoneyField id={`${idPrefix}-fixed`} label="Parcela fixa (R$)" error={errors.fixed} {...fixedProps} />
      <MoneyField
        id={`${idPrefix}-prepayment`}
        label="Valor do reforço programado (R$)"
        error={errors.amount}
        {...amountProps}
      />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Periodicidade do reforço</legend>
        {listOnly ? (
          <p role="note" className="text-sm text-muted-foreground">
            Este contrato tem reforços em meses específicos (lista). A periodicidade por lista não pode ser editada por
            esta tela; os meses atuais serão mantidos.
          </p>
        ) : (
          <FormField id={`${idPrefix}-every`} label="A cada N meses" error={errors.every}>
            <Input type="text" inputMode="numeric" {...everyProps} />
          </FormField>
        )}
      </fieldset>
      <RateField
        id={`${idPrefix}-reference-rate`}
        label="Taxa de referência ao mês (%, opcional)"
        description="Só para consulta; o contrato vale pela parcela e pelo reforço."
        {...referenceProps}
      />
    </>
  );
}
