"use client";

import { bps, cents, formatReais, isoDate, ScheduleError } from "@pilla/finance";
import type { Bps, Cents, IsoDate, ScheduledInstallment } from "@pilla/finance";
import { useState } from "react";
import type { JSX } from "react";
import { useForm, useWatch } from "react-hook-form";
import { simulate, simulateScheduledPrepayment } from "@/lib/simulation";
import type { ScheduledPrepaymentSimulation, SimulationResult } from "@/lib/simulation";
import { FormInputError, impliedRateText, normalizeSimulationValues, toSimulateRequest } from "@/lib/simulation-form";
import type { SimulationFormValues } from "@/lib/simulation-form";
import { validateRequiredDate, validateWholeNumber } from "@pilla/schemas";
import { MoneyField, moneyRule } from "@/components/shared/money-field";
import { PricingFields, pricingInstallmentRule, pricingRateRule } from "@/components/shared/pricing-fields";
import { FirstDueDateField } from "@/components/shared/first-due-date-field";
import { FormField } from "@/components/shared/form-field";
import { DataTable } from "@/components/shared/data-table";
import type { DataTableColumn } from "@/components/shared/data-table";
import { FrequencySelect } from "@/components/shared/frequency-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  prepaymentEveryRule,
  prepaymentPositionsRule,
  referenceRateRule,
  scheduledMoneyRule,
  ScheduledPrepaymentFields,
} from "@/components/loans/scheduled-prepayment-fields";
import { ScheduledPrepaymentSummary } from "@/components/loans/scheduled-prepayment-summary";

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
  | {
      readonly kind: "scheduled";
      readonly result: ScheduledPrepaymentSimulation;
      readonly principal: Cents;
      readonly fixedInstallment: Cents;
      readonly prepayment: Cents;
      readonly count: number;
      readonly referenceRate: Bps | null;
    }
  | { readonly kind: "invalid" }
  /** regra do reforço programado que a tela explica em pt-BR (RF-201), ex.: total não passa do principal */
  | { readonly kind: "message"; readonly text: string }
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
  type: "INSTALLMENT",
  fixedInstallment: "",
  prepaymentAmount: "",
  prepaymentMode: "EVERY",
  prepaymentEvery: "",
  prepaymentPositions: "",
  referenceRate: "",
};

/** "AAAA-MM-DD" para "dd/mm/aaaa". */
function formatDate(date: IsoDate): string {
  return date.split("-").reverse().join("/");
}

function reais(value: Cents): string {
  return `R$ ${formatReais(value)}`;
}

const columns: readonly DataTableColumn<ScheduledInstallment>[] = [
  { key: "number", header: "Nº", cell: (line) => line.number },
  { key: "due", header: "Vencimento", cell: (line) => formatDate(line.dueDate) },
  { key: "principal", header: "Principal", cell: (line) => formatReais(line.principal) },
  { key: "interest", header: "Juros", cell: (line) => formatReais(line.interest) },
  { key: "total", header: "Parcela", cell: (line) => formatReais(line.total) },
];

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
  const scheduled = watched.type === "INSTALLMENT_SCHEDULED_PREPAYMENT";
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  const onSubmit = (values: SimulationFormValues): void => {
    try {
      const request = toSimulateRequest(normalizeSimulationValues(values));
      // Cadastro retroativo não é simulado aqui (desembolso = hoje); o motivo aparece em vez de um aviso genérico.
      if (request.firstDueDate <= disbursementDate) {
        setOutcome({ kind: "past-due", firstDueDate: isoDate(request.firstDueDate) });
        return;
      }
      if (request.type === "INSTALLMENT_SCHEDULED_PREPAYMENT") {
        setOutcome({
          kind: "scheduled",
          result: simulateScheduledPrepayment(request, disbursementDate),
          principal: cents(BigInt(request.principalCents)),
          fixedInstallment: cents(BigInt(request.fixedInstallmentCents ?? 0)),
          prepayment: cents(BigInt(request.scheduledPrepaymentCents ?? 0)),
          count: request.installmentCount ?? 0,
          referenceRate: request.referenceRateBps === undefined ? null : bps(BigInt(request.referenceRateBps)),
        });
        return;
      }
      setOutcome({
        kind: "result",
        result: simulate(request, disbursementDate),
        count: request.installmentCount ?? 0,
        byInstallment: request.installmentAmountCents !== undefined,
      });
    } catch (error) {
      if (values.type === "INSTALLMENT_SCHEDULED_PREPAYMENT" && error instanceof FormInputError) {
        setOutcome({ kind: "message", text: error.message });
        return;
      }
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

        <FormField id="simulation-type" label="Modalidade">
          <select
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
            {...register("type")}
          >
            <option value="INSTALLMENT">Parcelado</option>
            <option value="INSTALLMENT_SCHEDULED_PREPAYMENT">Parcelado com reforços programados</option>
          </select>
        </FormField>

        {!scheduled && (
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
        )}

        <FormField id="simulation-count" label="Nº de parcelas" error={errors.installmentCount?.message}>
          <Input inputMode="numeric" {...register("installmentCount", { validate: validateWholeNumber(1) })} />
        </FormField>

        {scheduled && (
          <ScheduledPrepaymentFields
            idPrefix="simulation"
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
      {outcome.kind === "message" && <p role="alert">{outcome.text}</p>}
      {outcome.kind === "past-due" && (
        <p role="alert">
          {`O 1º vencimento (${formatDate(outcome.firstDueDate)}) deve ser posterior à data do desembolso, que na simulação é hoje (${formatDate(disbursementDate)}). Para um contrato antigo, use Novo contrato e informe a data do desembolso ao ativar.`}
        </p>
      )}
      {outcome.kind === "not-covering" && (
        <p role="alert">O valor das parcelas somadas não cobre o valor emprestado. Confira o valor da parcela.</p>
      )}

      {outcome.kind === "scheduled" && (
        <ScheduledPrepaymentSummary
          principal={outcome.principal}
          result={outcome.result}
          fixedInstallment={outcome.fixedInstallment}
          prepayment={outcome.prepayment}
          installmentCount={outcome.count}
          referenceRate={outcome.referenceRate}
        />
      )}

      {outcome.kind === "result" && (
        <>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <dt className="text-sm text-muted-foreground">Total a receber</dt>
            <dd className="font-medium">{reais(outcome.result.total)}</dd>
            <dt className="text-sm text-muted-foreground">Juros</dt>
            <dd className="font-medium">{reais(outcome.result.interest)}</dd>
            <dt className="text-sm text-muted-foreground">Parcela</dt>
            <dd className="font-medium">{`${String(outcome.count)} × ${reais(outcome.result.installmentAmount)}`}</dd>
            {outcome.byInstallment && (
              <>
                <dt className="text-sm text-muted-foreground">Taxa ao mês (calculada)</dt>
                <dd className="font-medium">{`${formatReais(cents(outcome.result.monthlyRate))}%`}</dd>
              </>
            )}
          </dl>
          <DataTable
            columns={columns}
            rows={outcome.result.schedule}
            getRowKey={(line) => String(line.number)}
            emptyText="Sem parcelas."
          />
        </>
      )}
    </section>
  );
}
