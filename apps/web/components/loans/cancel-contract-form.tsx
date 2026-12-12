"use client";

import { useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cents, formatReais } from "@pilla/finance";
import type { LoanCancellationResponse } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDateBr, type LoanActionResult } from "./loan-actions";

const money = (value: number): string => `${value < 0 ? "-" : ""}R$ ${formatReais(cents(BigInt(Math.abs(value))))}`;

const ENTRY_TYPE: Readonly<Record<string, string>> = {
  DISBURSEMENT: "Desembolso",
  REPAYMENT: "Recebimento",
  REVERSAL: "Estorno",
  ADJUSTMENT: "Ajuste",
};
const COMPONENT: Readonly<Record<string, string>> = {
  PRINCIPAL: "principal",
  INTEREST: "juros",
  LATE_CHARGES: "encargos",
  RECOVERY: "recuperação",
};

export type CancelContractFormProps = {
  readonly loanId: string;
  readonly version: number;
  readonly preview: LoanCancellationResponse;
  readonly onCancel: (id: string, version: number, input: unknown) => Promise<LoanActionResult>;
};

/**
 * Cancelar contrato por cadastro errado (ADR-0025): mostra o que será estornado (pagamentos, lançamentos do Caixa e
 * desembolso), pede o motivo e só então confirma. Nada é apagado; o contrato fica CANCELADO.
 */
export function CancelContractForm({ loanId, version, preview, onCancel }: CancelContractFormProps): ReactElement {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});

  function submit(): void {
    setError(null);
    setFieldErrors({});
    startTransition(async () => {
      const result = await onCancel(loanId, version, { reason });
      if (result.ok) {
        toast.success("Contrato cancelado e Caixa estornado.");
        router.push(`/emprestimos/${loanId}`);
        return;
      }
      setFieldErrors(result.fieldErrors);
      setError(result.message);
    });
  }

  if (!preview.allowed) {
    return (
      <p role="alert" className="max-w-xl text-sm text-destructive">
        {preview.detail}
      </p>
    );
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
      <p className="text-sm text-muted-foreground">
        Use para cadastro errado. Nada é apagado: o contrato fica cancelado, com o motivo, e sai dos saldos, alertas,
        indicadores e do portal do cliente. Para dívida que não vai ser paga, use Baixar como perda.
      </p>
      <section aria-label="Pagamentos a estornar" className="flex flex-col gap-1">
        <h2 className="font-medium">Pagamentos a estornar</h2>
        {preview.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum pagamento.</p>
        ) : (
          <ul className="text-sm">
            {preview.payments.map((payment) => (
              <li key={payment.id}>
                {formatDateBr(payment.paidAt)} · {money(payment.amountCents)} ·{" "}
                {payment.status === "CONFIRMED" ? "confirmado (será estornado)" : "em conferência (será rejeitado)"}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Lançamentos do Caixa" className="flex flex-col gap-1">
        <h2 className="font-medium">Lançamentos do Caixa que serão estornados</h2>
        {preview.ledgerEntries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum lançamento.</p>
        ) : (
          <ul className="text-sm">
            {preview.ledgerEntries.map((entry, index) => (
              <li key={`${entry.entryDate}-${String(index)}`}>
                {formatDateBr(entry.entryDate)} · {ENTRY_TYPE[entry.type] ?? entry.type}
                {entry.component === null ? "" : ` (${COMPONENT[entry.component] ?? entry.component})`} ·{" "}
                {money(entry.amountCents)}
              </li>
            ))}
          </ul>
        )}
        {preview.disbursement !== null && (
          <p className="text-sm">
            O desembolso de {money(preview.disbursement.principalCents)} volta ao Caixa, e cada recebimento acima é
            estornado.
          </p>
        )}
      </section>
      <FormField id="reason" label="Motivo" {...(fieldErrors.reason ? { error: fieldErrors.reason } : {})}>
        <Textarea
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </FormField>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" disabled={pending}>
          Cancelar contrato e estornar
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
