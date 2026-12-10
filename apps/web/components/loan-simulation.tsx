"use client";

import { formatReais } from "@pilla/finance";
import type { Cents, IsoDate } from "@pilla/finance";
import { useState } from "react";
import type { JSX } from "react";
import { useForm, useWatch } from "react-hook-form";
import { simulate } from "@/lib/simulation";
import type { SimulationResult } from "@/lib/simulation";
import { normalizeSimulationValues, toSimulateRequest } from "@/lib/simulation-form";
import type { SimulationFormValues } from "@/lib/simulation-form";
import { validateRequiredDate, validateWholeNumber } from "@pilla/schemas";
import { MoneyField, moneyRule } from "@/components/shared/money-field";
import { RateField, rateRule } from "@/components/shared/rate-field";
import { FirstDueDateField } from "@/components/shared/first-due-date-field";
import { FormField } from "@/components/shared/form-field";
import { FrequencySelect } from "@/components/shared/frequency-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface LoanSimulationProps {
  /** data do desembolso usada no cálculo (RFC-002: o relógio vem de fora) */
  readonly disbursementDate: IsoDate;
}

type Outcome =
  | { readonly kind: "idle" }
  | { readonly kind: "result"; readonly result: SimulationResult; readonly count: number }
  | { readonly kind: "invalid" };

const defaultValues: SimulationFormValues = {
  amount: "",
  monthlyRate: "",
  installmentCount: "",
  frequency: "MONTHLY",
  firstDueDate: "",
};

/** "AAAA-MM-DD" para "dd/mm/aaaa". */
function formatDate(date: IsoDate): string {
  return date.split("-").reverse().join("/");
}

function reais(value: Cents): string {
  return `R$ ${formatReais(value)}`;
}

/**
 * Tela de simulação do ADMIN (PRD-001 RF-10), sem gravar e sem chamar a API (ADR-0013): o cálculo roda no
 * navegador com `toSimulateRequest` e `simulate` (E6-F01). Mesmos campos e regras do novo contrato (DEF-021):
 * valor/taxa digitados de forma natural ("1000", "6"), erro por campo no blur que some quando o valor fica válido,
 * D+30 em dia útil. Erro que só o cálculo pega (ex.: DueDateError da RN-C04) vira o alerta "Confira os campos da
 * simulação." no lugar do resultado.
 */
export function LoanSimulation({ disbursementDate }: LoanSimulationProps): JSX.Element {
  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<SimulationFormValues>({ defaultValues, mode: "onTouched" });
  const firstDueDate = useWatch({ control, name: "firstDueDate" });
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  const onSubmit = (values: SimulationFormValues): void => {
    try {
      const request = toSimulateRequest(normalizeSimulationValues(values));
      setOutcome({ kind: "result", result: simulate(request, disbursementDate), count: request.installmentCount ?? 0 });
    } catch {
      setOutcome({ kind: "invalid" });
    }
  };

  return (
    <section className="space-y-6">
      <form
        onSubmit={(event) =>
          void handleSubmit(onSubmit, () => {
            setOutcome({ kind: "invalid" });
          })(event)
        }
        noValidate
        className="grid max-w-xl gap-4 sm:grid-cols-2"
      >
        <MoneyField
          id="simulation-amount"
          label="Valor emprestado"
          error={errors.amount?.message}
          {...register("amount", moneyRule)}
        />

        <RateField
          id="simulation-rate"
          label="Taxa ao mês (%)"
          error={errors.monthlyRate?.message}
          {...register("monthlyRate", rateRule)}
        />

        <FormField id="simulation-count" label="Nº de parcelas" error={errors.installmentCount?.message}>
          <Input inputMode="numeric" {...register("installmentCount", { validate: validateWholeNumber(1) })} />
        </FormField>

        <FormField id="simulation-frequency" label="Periodicidade">
          <FrequencySelect {...register("frequency")} />
        </FormField>

        <FormField id="simulation-first-due-date" label="1º vencimento" error={errors.firstDueDate?.message}>
          <FirstDueDateField
            {...register("firstDueDate", { validate: validateRequiredDate })}
            value={firstDueDate}
            onSuggest={(iso) => {
              setValue("firstDueDate", iso, { shouldValidate: true, shouldTouch: true });
            }}
          />
        </FormField>

        <div className="flex items-end">
          <Button type="submit">Simular</Button>
        </div>
      </form>

      {outcome.kind === "invalid" && <p role="alert">Confira os campos da simulação.</p>}

      {outcome.kind === "result" && (
        <>
          <dl>
            <dt>Total a receber</dt>
            <dd>{reais(outcome.result.total)}</dd>
            <dt>Juros</dt>
            <dd>{reais(outcome.result.interest)}</dd>
            <dt>Parcela</dt>
            <dd>{`${String(outcome.count)} × ${reais(outcome.result.installmentAmount)}`}</dd>
          </dl>
          <table>
            <thead>
              <tr>
                <th>Nº</th>
                <th>Vencimento</th>
                <th>Principal</th>
                <th>Juros</th>
                <th>Parcela</th>
              </tr>
            </thead>
            <tbody>
              {outcome.result.schedule.map((line) => (
                <tr key={line.number}>
                  <td>{line.number}</td>
                  <td>{formatDate(line.dueDate)}</td>
                  <td>{formatReais(line.principal)}</td>
                  <td>{formatReais(line.interest)}</td>
                  <td>{formatReais(line.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
