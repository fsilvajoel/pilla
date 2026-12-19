"use client";

import { useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cents, formatReais } from "@pilla/finance";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LoanActionResult } from "./loan-actions";
import { rolloverPreview, type RolloverKind } from "./rollover-preview";
import { DateField } from "@/components/shared/date-field";
import { describeNewLoanError } from "@/lib/new-loan";
import { toScheduledRenegotiationRequest, type RolloverScheduledValues } from "@/lib/rollover-scheduled";
import { validateEveryPeriods } from "@/lib/prepayment-positions";
import { ScheduledPrepaymentFields } from "./scheduled-prepayment-fields";

export type RolloverFormProps = {
  readonly kind: RolloverKind;
  readonly loanId: string;
  readonly installmentCount: number | null;
  /** cotação de hoje, base do que o novo contrato vai levar */
  readonly quote: {
    readonly amountCents: number;
    readonly principalCents: number;
    readonly interestCents: number;
    readonly lateChargesCents: number;
    readonly date: string;
  };
  /** renegociação: valores iniciais de "Parcelado com reforços programados" (do contrato de origem, se for dessa modalidade) */
  readonly scheduledInitial?: Omit<RolloverScheduledValues, "firstDueDate" | "installmentCount"> | undefined;
  /** renegociação: abre já na modalidade de reforços programados (contrato de origem dela) */
  readonly scheduledByDefault?: boolean | undefined;
  readonly onSubmit: (id: string, input: unknown) => Promise<LoanActionResult>;
};

const money = (value: number): string => `R$ ${formatReais(cents(BigInt(value)))}`;

/** Renovar ou renegociar: mostra o novo principal (e a parte capitalizada) antes de confirmar e abre o novo DRAFT. */
export function RolloverForm(props: RolloverFormProps): ReactElement {
  const { kind, loanId, installmentCount, quote, onSubmit, scheduledInitial, scheduledByDefault = false } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [firstDueDate, setFirstDueDate] = useState("");
  const [count, setCount] = useState(installmentCount === null ? "" : String(installmentCount));
  const [scheduled, setScheduled] = useState(scheduledByDefault);
  const [fixed, setFixed] = useState(scheduledInitial?.fixedInstallment ?? "");
  const [amount, setAmount] = useState(scheduledInitial?.prepaymentAmount ?? "");
  const [every, setEvery] = useState(scheduledInitial?.prepaymentEvery ?? "");
  const [reference, setReference] = useState(scheduledInitial?.referenceRate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const preview = rolloverPreview(kind, quote);
  const renewal = kind === "RENEWAL";
  const scheduledOn = !renewal && scheduled;
  const positions = scheduledInitial?.prepaymentPositions;
  const listOnly = every.trim() === "" && positions !== undefined;
  const everyError = scheduledOn && !listOnly ? validateEveryPeriods(every, count) : true;

  function submit(): void {
    setError(null);
    setFieldErrors({});
    const parsedCount = Number(count);
    let body: unknown = {
      firstDueDate,
      ...(Number.isInteger(parsedCount) && parsedCount > 0 ? { installmentCount: parsedCount } : {}),
    };
    if (scheduledOn) {
      try {
        body = toScheduledRenegotiationRequest(
          {
            firstDueDate,
            installmentCount: count,
            fixedInstallment: fixed,
            prepaymentAmount: amount,
            prepaymentEvery: every,
            prepaymentPositions: positions,
            referenceRate: reference,
          },
          preview.newPrincipalCents,
        );
      } catch (caught: unknown) {
        setError(describeNewLoanError(caught));
        return;
      }
    }
    startTransition(async () => {
      const result = await onSubmit(loanId, body);
      if (result.ok) {
        toast.success(renewal ? "Renovação criada em rascunho." : "Renegociação criada em rascunho.");
        router.push(`/emprestimos/${result.id}`);
        return;
      }
      setFieldErrors(result.fieldErrors);
      setError(result.message);
    });
  }

  return (
    <form
      noValidate
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <dl className="grid grid-cols-2 gap-4" aria-label="Novo contrato">
        <div>
          <dt className="text-sm text-muted-foreground">Novo principal</dt>
          <dd className="font-medium">{money(preview.newPrincipalCents)}</dd>
        </div>
        {!renewal && (
          <div>
            <dt className="text-sm text-muted-foreground">Parte capitalizada</dt>
            <dd className="font-medium">{money(preview.capitalizedCents)}</dd>
          </div>
        )}
      </dl>
      {!renewal && (
        <FormField id="loanType" label="Modalidade do novo contrato">
          <select
            className="h-9 rounded-md border bg-background px-3 text-sm"
            value={scheduled ? "INSTALLMENT_SCHEDULED_PREPAYMENT" : "KEEP"}
            onChange={(event) => {
              setScheduled(event.target.value === "INSTALLMENT_SCHEDULED_PREPAYMENT");
            }}
          >
            <option value="KEEP">Manter a modalidade do contrato</option>
            <option value="INSTALLMENT_SCHEDULED_PREPAYMENT">Parcelado com reforços programados</option>
          </select>
        </FormField>
      )}
      <FormField
        id="firstDueDate"
        label="1º vencimento"
        {...(fieldErrors.firstDueDate ? { error: fieldErrors.firstDueDate } : {})}
      >
        <DateField
          value={firstDueDate}
          onChange={(event) => {
            setFirstDueDate(event.target.value);
          }}
        />
      </FormField>
      <FormField
        id="installmentCount"
        label="Nº de parcelas"
        {...(fieldErrors.installmentCount ? { error: fieldErrors.installmentCount } : {})}
      >
        <Input
          type="text"
          inputMode="numeric"
          value={count}
          onChange={(event) => {
            setCount(event.target.value);
          }}
        />
      </FormField>
      {scheduledOn && (
        <ScheduledPrepaymentFields
          idPrefix="rollover"
          mode={listOnly ? "POSITIONS" : "EVERY"}
          fixedProps={{
            value: fixed,
            onChange: (event) => {
              setFixed(event.target.value);
            },
          }}
          amountProps={{
            value: amount,
            onChange: (event) => {
              setAmount(event.target.value);
            },
          }}
          everyProps={{
            value: every,
            onChange: (event) => {
              setEvery(event.target.value);
            },
          }}
          referenceProps={{
            value: reference,
            onChange: (event) => {
              setReference(event.target.value);
            },
          }}
          errors={{ every: typeof everyError === "string" && every !== "" ? everyError : undefined }}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {renewal ? "Renovar" : "Renegociar"}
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
