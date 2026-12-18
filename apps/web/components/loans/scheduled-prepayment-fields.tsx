import type { ComponentProps, ReactElement } from "react";
import { validateMoney, validateRate } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { MoneyField } from "@/components/shared/money-field";
import { RateField } from "@/components/shared/rate-field";
import { Input } from "@/components/ui/input";
import { validateEveryPeriods, validatePositionsText } from "@/lib/prepayment-positions";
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

/** "Meses específicos": só vale com a modalidade do reforço programado e o modo "meses específicos". */
export const prepaymentPositionsRule = {
  validate: (value: string | undefined, form: SimulationFormValues) =>
    form.type !== SCHEDULED ||
    form.prepaymentMode !== "POSITIONS" ||
    validatePositionsText(value ?? "", form.installmentCount),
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
  readonly modeProps: Omit<ComponentProps<"input">, "id" | "type" | "value">;
  readonly everyProps: Omit<ComponentProps<"input">, "id">;
  readonly positionsProps: Omit<ComponentProps<"input">, "id">;
  readonly referenceProps: Omit<ComponentProps<"input">, "id">;
  readonly errors: {
    readonly fixed?: string | undefined;
    readonly amount?: string | undefined;
    readonly every?: string | undefined;
    readonly positions?: string | undefined;
  };
};

/**
 * Campos de "Parcelado com reforços programados" (PRD-005 RF-200, RFC-009 §3.6): parcela fixa, valor do reforço e
 * a periodicidade dele ("a cada N meses" ou "meses específicos"). Sem taxa ao mês: a taxa equivalente é calculada.
 */
export function ScheduledPrepaymentFields({
  idPrefix,
  mode,
  fixedProps,
  amountProps,
  modeProps,
  everyProps,
  positionsProps,
  referenceProps,
  errors,
}: ScheduledPrepaymentFieldsProps): ReactElement {
  const every = mode !== "POSITIONS";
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
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" value="EVERY" className="size-4" {...modeProps} />A cada N meses
        </label>
        {every && (
          <FormField id={`${idPrefix}-every`} label="N (meses)" error={errors.every}>
            <Input type="text" inputMode="numeric" {...everyProps} />
          </FormField>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" value="POSITIONS" className="size-4" {...modeProps} />
          Meses específicos
        </label>
        {!every && (
          <FormField
            id={`${idPrefix}-positions`}
            label="Meses com reforço (ex.: 2, 4, 6)"
            error={errors.positions}
            description="Números de 1 até o nº de parcelas, sem repetir."
          >
            <Input type="text" inputMode="numeric" {...positionsProps} />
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
