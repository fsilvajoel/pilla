import type { ComponentProps, ReactElement } from "react";
import { validateMoney, validateRate } from "@pilla/schemas";
import { MoneyField } from "@/components/shared/money-field";
import { RateField } from "@/components/shared/rate-field";
import { FormField } from "@/components/shared/form-field";
import type { PricingMode, SimulationFormValues } from "@/lib/simulation-form";

// Juros mensais com reforço (RFC-006) vale sempre pela taxa: o modo "valor da parcela" não se aplica a ele.
function byInstallment(form: SimulationFormValues): boolean {
  return form.pricing === "INSTALLMENT" && form.type !== "INTEREST_ONLY";
}

/** Só valida a taxa quando o contrato vale pela taxa (pela parcela o campo fica escondido). */
export const pricingRateRule = {
  validate: (value: string, form: SimulationFormValues) => byInstallment(form) || validateRate(value),
};

/** Só valida o valor da parcela quando o contrato vale pela parcela. */
export const pricingInstallmentRule = {
  validate: (value: string | undefined, form: SimulationFormValues) =>
    !byInstallment(form) || validateMoney(value ?? ""),
};

export interface PricingFieldsProps {
  /** ids dos campos (a simulação, o novo contrato e a edição usam ids diferentes) */
  readonly ids: { readonly mode: string; readonly rate: string; readonly installmentAmount: string };
  readonly mode: PricingMode | undefined;
  /** retorno de `register("pricing")` */
  readonly pricingProps: Omit<ComponentProps<"select">, "id">;
  /** retorno de `register("monthlyRate", pricingRateRule)` */
  readonly rateProps: Omit<ComponentProps<"input">, "id">;
  /** retorno de `register("installmentAmount", pricingInstallmentRule)` (campo com a máscara de moeda) */
  readonly amountProps: Omit<ComponentProps<"input">, "id">;
  readonly rateError?: string | undefined;
  readonly amountError?: string | undefined;
  /** taxa ao mês calculada a partir da parcela ("8,33"), ou null enquanto não dá para calcular */
  readonly impliedRate: string | null;
}

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

/**
 * Taxa OU valor da parcela: o ADMIN escolhe como informar o contrato. Pela parcela, total = parcela × nº de
 * parcelas, juros = total − principal e a taxa ao mês é calculada e mostrada abaixo do campo. O valor usa a máscara
 * de moeda (`MoneyField`). Fino sobre os campos; o formulário registra os três (`register`) e passa os retornos.
 */
export function PricingFields({
  ids,
  mode,
  pricingProps,
  rateProps,
  amountProps,
  rateError,
  amountError,
  impliedRate,
}: PricingFieldsProps): ReactElement {
  return (
    <>
      <FormField id={ids.mode} label="Informar">
        <select className={selectClass} {...pricingProps}>
          <option value="RATE">Taxa ao mês</option>
          <option value="INSTALLMENT">Valor da parcela</option>
        </select>
      </FormField>
      {mode === "INSTALLMENT" ? (
        <MoneyField
          id={ids.installmentAmount}
          label="Valor da parcela"
          error={amountError}
          description={impliedRate === null ? undefined : `Taxa calculada: ${impliedRate}% ao mês`}
          {...amountProps}
        />
      ) : (
        <RateField id={ids.rate} label="Taxa ao mês (%)" error={rateError} {...rateProps} />
      )}
    </>
  );
}
