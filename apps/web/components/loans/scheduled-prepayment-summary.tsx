import type { ReactElement } from "react";
import { cents, formatReais } from "@pilla/finance";
import type { Bps, Cents } from "@pilla/finance";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { formatDateBr } from "./loan-actions";
import type { ScheduledPrepaymentLine, ScheduledPrepaymentSimulation } from "@/lib/simulation";

const plain = (value: bigint): string => formatReais(cents(value));
const money = (value: Cents): string => `R$ ${plain(value)}`;

/** Taxa em bps como "9,98% a.m. simples" (bps ÷ 100, duas casas). */
export function equivalentRateText(rate: Bps): string {
  return `${plain(rate)}% a.m. simples`;
}

const columns: readonly DataTableColumn<ScheduledPrepaymentLine>[] = [
  { key: "number", header: "Nº", cell: (line) => line.number },
  { key: "due", header: "Vencimento", cell: (line) => formatDateBr(line.dueDate) },
  { key: "fixed", header: "Parcela fixa", cell: (line) => plain(line.fixedCents) },
  {
    key: "prepayment",
    header: "Reforço",
    cell: (line) => (line.prepaymentCents === 0n ? "—" : plain(line.prepaymentCents)),
  },
  { key: "total", header: "Total", cell: (line) => plain(line.totalCents) },
  { key: "principal", header: "Principal", cell: (line) => plain(line.principalCents) },
  { key: "interest", header: "Juros", cell: (line) => plain(line.interestCents) },
];

export type ScheduledPrepaymentSummaryProps = {
  readonly principal: Cents;
  readonly result: ScheduledPrepaymentSimulation;
  readonly fixedInstallment: Cents;
  readonly prepayment: Cents;
  readonly installmentCount: number;
  /** taxa de referência informada, se houver */
  readonly referenceRate: Bps | null;
};

/** Resumo e tabela de "Parcelado com reforços programados" (PRD-004: DataTable; PRD-005 RF-203), da simulação e da prévia. */
export function ScheduledPrepaymentSummary({
  principal,
  result,
  fixedInstallment,
  prepayment,
  installmentCount,
  referenceRate,
}: ScheduledPrepaymentSummaryProps): ReactElement {
  const items: readonly { readonly label: string; readonly value: string }[] = [
    { label: "Valor emprestado", value: money(principal) },
    ...(referenceRate === null ? [] : [{ label: "Taxa de referência", value: `${plain(referenceRate)}% a.m.` }]),
    { label: "Taxa equivalente (somente leitura)", value: equivalentRateText(result.equivalentRate) },
    { label: "Juros", value: money(result.interest) },
    { label: "Total a receber", value: money(result.total) },
    { label: "Parcela fixa", value: money(fixedInstallment) },
    { label: "Reforço", value: money(prepayment) },
    { label: "Nº de parcelas", value: String(installmentCount) },
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className="font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>
      <DataTable
        columns={columns}
        rows={result.lines}
        getRowKey={(line) => String(line.number)}
        emptyText="Sem parcelas."
      />
    </>
  );
}
