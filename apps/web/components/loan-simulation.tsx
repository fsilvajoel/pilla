"use client";

import { cents, formatReais, isoDate, ScheduleError } from "@pilla/finance";
import type { Cents, IsoDate } from "@pilla/finance";
import { useState } from "react";
import type { JSX } from "react";
import { useForm, useWatch } from "react-hook-form";
import { simulate } from "@/lib/simulation";
import type { SimulationResult } from "@/lib/simulation";
import { impliedRateText, normalizeSimulationValues, toSimulateRequest } from "@/lib/simulation-form";
import type { SimulationFormValues } from "@/lib/simulation-form";
import { validateRequiredDate, validateWholeNumber } from "@pilla/schemas";
import { MoneyField, moneyRule } from "@/components/shared/money-field";
import { PricingFields, pricingInstallmentRule, pricingRateRule } from "@/components/shared/pricing-fields";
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
  | {
      readonly kind: "result";
      readonly result: SimulationResult;
      readonly count: number;
      /** contrato pela parcela: a taxa foi calculada, então o resumo a mostra */
      readonly byInstallment: boolean;
    }
  | { readonly kind: "invalid" }
  /** 1º vencimento não posterior ao desembolso (RN-C04): a simulação sempre desembolsa hoje */
  | { readonly kind: "past-due"; readonly firstDueDate: IsoDate }
  /** pela parcela: as parcelas somadas não chegam ao valor emprestado */
  | { readonly kind: "not-covering" };

const defaultValues: SimulationFormValues = {
  amount: "",
  monthlyRate: "",
  pricing: "RATE",
  installmentAmount: "",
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
  const watched = useWatch({ control });
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  const onSubmit = (values: SimulationFormValues): void => {
    try {
      const request = toSimulateRequest(normalizeSimulationValues(values));
      // Cadastro retroativo não é simulado aqui (desembolso = hoje); o motivo aparece em vez de um aviso genérico.
      if (request.firstDueDate <= disbursementDate) {
        setOutcome({ kind: "past-due", firstDueDate: isoDate(request.firstDueDate) });
        return;
      }
      setOutcome({
        kind: "result",
        result: simulate(request, disbursementDate),
        count: request.installmentCount ?? 0,
        byInstallment: request.installmentAmountCents !== undefined,
      });
    } catch (error) {
      setOutcome({ kind: error instanceof ScheduleError ? "not-covering" : "invalid" });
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

        <PricingFields
          ids={{ mode: "simulation-pricing", rate: "simulation-rate", installmentAmount: "simulation-installment" }}
          mode={watched.pricing}
          pricingProps={register("pricing")}
          rateProps={register("monthlyRate", pricingRateRule)}
          amountProps={register("installmentAmount", pricingInstallmentRule)}
          rateError={errors.monthlyRate?.message}
          amountError={errors.installmentAmount?.message}
          impliedRate={impliedRateText({ ...defaultValues, ...watched })}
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
      {outcome.kind === "past-due" && (
        <p role="alert">
          {`O 1º vencimento (${formatDate(outcome.firstDueDate)}) deve ser posterior à data do desembolso, que na simulação é hoje (${formatDate(disbursementDate)}). Para um contrato antigo, use Novo contrato e informe a data do desembolso ao ativar.`}
        </p>
      )}
      {outcome.kind === "not-covering" && (
        <p role="alert">O valor das parcelas somadas não cobre o valor emprestado. Confira o valor da parcela.</p>
      )}

      {outcome.kind === "result" && (
        <>
          <dl>
            <dt>Total a receber</dt>
            <dd>{reais(outcome.result.total)}</dd>
            <dt>Juros</dt>
            <dd>{reais(outcome.result.interest)}</dd>
            <dt>Parcela</dt>
            <dd>{`${String(outcome.count)} × ${reais(outcome.result.installmentAmount)}`}</dd>
            {outcome.byInstallment && (
              <>
                <dt>Taxa ao mês (calculada)</dt>
                <dd>{`${formatReais(cents(outcome.result.monthlyRate))}%`}</dd>
              </>
            )}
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
