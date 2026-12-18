"use client";

import type { ReactElement } from "react";
import { cents, formatReais, isoDate, type ScheduledInstallment } from "@pilla/finance";
import type { LoanDetailResponse } from "@pilla/schemas";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { preview } from "@/lib/loan-draft-preview";
import { formatDateBr } from "./loan-actions";
import { ScheduledPrepaymentSummary } from "./scheduled-prepayment-summary";

const plain = (value: bigint): string => formatReais(cents(value));
const money = (value: bigint): string => `R$ ${plain(value)}`;

const columns: readonly DataTableColumn<ScheduledInstallment>[] = [
  { key: "number", header: "Nº", cell: (i) => i.number },
  { key: "due", header: "Vencimento", cell: (i) => formatDateBr(i.dueDate) },
  { key: "principal", header: "Principal", cell: (i) => plain(i.principal) },
  { key: "interest", header: "Juros", cell: (i) => plain(i.interest) },
  { key: "total", header: "Parcela", cell: (i) => plain(i.total) },
];

export type LoanDraftPreviewProps = {
  readonly loan: LoanDetailResponse;
  /** data do desembolso escolhida na tela (estado levantado no wrapper) */
  readonly disbursedAt: string;
};

type Card = { readonly label: string; readonly value: string };

/** Prévia do contrato em rascunho (RFC-008 §3.4): calculada no navegador, sem chamar a API. */
export function LoanDraftPreview({ loan, disbursedAt }: LoanDraftPreviewProps): ReactElement {
  const principal = BigInt(loan.principalCents);
  let result: ReturnType<typeof preview>;
  try {
    result = preview(loan, isoDate(disbursedAt));
  } catch {
    // Data de desembolso incompleta ou inválida enquanto o usuário digita.
    result = { kind: "ERROR", message: "Informe uma data de desembolso válida para ver a prévia." };
  }

  const cards: readonly Card[] =
    result.kind === "CLOSED"
      ? [
          { label: "Juros", value: money(result.interest) },
          { label: "Total", value: money(result.total) },
          { label: "Pago", value: money(0n) },
          { label: "Saldo devedor", value: money(result.total) },
        ]
      : result.kind === "SCHEDULED_PREPAYMENT"
        ? [
            { label: "Juros", value: money(result.interest) },
            { label: "Total", value: money(result.total) },
            { label: "Pago", value: money(0n) },
            { label: "Saldo devedor", value: money(result.total) },
          ]
        : result.kind === "OPEN_ENDED"
          ? [
              { label: "Juros", value: "—" },
              { label: "Total", value: "—" },
              { label: "Pago", value: money(0n) },
              { label: "Saldo devedor", value: `${money(principal)} + juros mensais` },
            ]
          : [
              { label: "Juros", value: "—" },
              { label: "Total", value: "—" },
              { label: "Pago", value: money(0n) },
              { label: "Saldo devedor", value: "—" },
            ];

  return (
    <section aria-label="Prévia do contrato" className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold">Prévia do contrato</h2>
        <Badge variant="secondary">Previsão</Badge>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {cards.map((item) => (
          <div key={item.label}>
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className="font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>
      {result.kind === "ERROR" && (
        <Alert variant="destructive">
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
      {result.kind === "OPEN_ENDED" && (
        <dl className="grid grid-cols-2 gap-4 rounded-lg border p-4 sm:grid-cols-4">
          <div>
            <dt className="text-sm text-muted-foreground">Parcela fixa</dt>
            <dd className="font-medium">{money(result.fixedInstallment)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Taxa ao mês</dt>
            <dd className="font-medium">{`${plain(result.monthlyRate)}%`}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Juros do 1º período</dt>
            <dd className="font-medium">{money(result.firstPeriodInterest)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Nº de parcelas</dt>
            <dd className="font-medium">∞</dd>
          </div>
        </dl>
      )}
      {result.kind === "SCHEDULED_PREPAYMENT" && (
        <ScheduledPrepaymentSummary
          principal={cents(principal)}
          result={result}
          fixedInstallment={result.fixedInstallment}
          prepayment={result.prepayment}
          installmentCount={result.installmentCount}
          referenceRate={result.referenceRate}
        />
      )}
      {result.kind !== "OPEN_ENDED" && result.kind !== "SCHEDULED_PREPAYMENT" && (
        <DataTable
          columns={columns}
          rows={result.kind === "CLOSED" ? result.schedule : []}
          getRowKey={(i) => String(i.number)}
          emptyText={result.kind === "ERROR" ? "Prévia indisponível." : "Sem parcelas."}
        />
      )}
    </section>
  );
}
