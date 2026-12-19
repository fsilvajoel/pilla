import type { LoanAmendmentResponse, LoanDetailResponse } from "@pilla/schemas";
import type { ReactElement, ReactNode } from "react";
import Link from "next/link";
import { bps, cents, formatReais } from "@pilla/finance";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { installmentStatusLabel, loanStandingLabel, loanStatusLabel } from "@/lib/labels";
import { acceptsPayment } from "@/components/payments/payment-actions";
import { scheduledPrepaymentDetailOf } from "@/lib/scheduled-prepayment-detail";
import { scheduledPositionsOf } from "@/lib/simulation";
import { equivalentRateText } from "./scheduled-prepayment-summary";
import { canCancelContract, canRollover, formatDateBr, showEditButton } from "./loan-actions";

type Installment = LoanDetailResponse["installments"][number];

const plain = (value: number): string => formatReais(cents(BigInt(value)));
const money = (value: number): string => `R$ ${plain(value)}`;

const ROLLOVER_LINKS = [
  { path: "renovar", label: "Renovar" },
  { path: "renegociar", label: "Renegociar" },
  { path: "baixa", label: "Baixar como perda" },
  { path: "quitacao", label: "Cotação de quitação" },
] as const;

const prepaymentColumn: DataTableColumn<Installment> = {
  key: "scheduledPrepayment",
  header: "Reforço",
  cell: (i) => (i.scheduledPrepaymentCents === null ? "—" : plain(i.scheduledPrepaymentCents)),
};

const columns: readonly DataTableColumn<Installment>[] = [
  { key: "number", header: "Nº", cell: (i) => i.number },
  { key: "due", header: "Vencimento", cell: (i) => formatDateBr(i.dueDate) },
  { key: "total", header: "Parcela", cell: (i) => plain(i.totalCents) },
  { key: "paid", header: "Pago", cell: (i) => plain(i.paidCents) },
  { key: "open", header: "Em aberto", cell: (i) => plain(i.openCents + i.lateChargesCents) },
  { key: "chargesCharged", header: "Encargos cobrados", cell: (i) => plain(i.lateChargesChargedCents) },
  { key: "chargesPaid", header: "Encargos pagos", cell: (i) => plain(i.lateChargesPaidCents) },
  { key: "charges", header: "Encargos em aberto", cell: (i) => plain(i.lateChargesCents) },
  {
    key: "status",
    header: "Situação",
    cell: (i) => (
      <Badge variant={i.status === "PAID" ? "success" : i.status.startsWith("OVERDUE") ? "destructive" : "secondary"}>
        {installmentStatusLabel[i.status]}
      </Badge>
    ),
  },
];

/** Modalidade de reforços programados: a coluna Reforço entra logo depois de Parcela (RFC-009 §3.4). */
const scheduledColumns: readonly DataTableColumn<Installment>[] = columns.flatMap((column) =>
  column.key === "total" ? [column, prepaymentColumn] : [column],
);

export type LoanDetailViewProps = {
  readonly loan: LoanDetailResponse;
  /** só em contrato ativo: se a edição é possível (ADR-0022) e, se não, o motivo */
  readonly amendment?: LoanAmendmentResponse | null;
  readonly children?: ReactNode;
};

/** Detalhe do contrato (RF-18); `children` recebe as ações do rascunho. */
export function LoanDetailView({ loan, amendment = null, children }: LoanDetailViewProps): ReactElement {
  const editable = showEditButton(loan.status, loan.type, amendment?.allowed === true);
  const isDraft = loan.status === "DRAFT";
  // Em rascunho os valores gravados são zerados; quem mostra juros, total e saldo é a prévia (RFC-008 §3.4).
  const scheduled = scheduledPrepaymentDetailOf(loan);
  const equivalentRateBps = scheduled?.equivalentRateBps ?? null;
  const summary = [
    { label: "Valor emprestado", value: money(loan.principalCents) },
    scheduled === null
      ? { label: "Taxa ao mês", value: `${plain(loan.monthlyInterestRateBps)}%` }
      : {
          label: "Taxa equivalente (somente leitura)",
          value: equivalentRateText(bps(BigInt(equivalentRateBps ?? loan.monthlyInterestRateBps))),
        },
    ...(isDraft
      ? []
      : [
          { label: "Juros", value: money(loan.interestCents) },
          { label: "Total", value: money(loan.totalCents) },
          { label: "Pago", value: money(loan.paidCents) },
          ...(loan.discountCents > 0 ? [{ label: "Desconto concedido", value: money(loan.discountCents) }] : []),
          { label: "Saldo devedor", value: money(loan.outstandingCents) },
        ]),
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Contrato ${loan.loanNumber}`}
        description={`${loan.personName} · ${loanStatusLabel[loan.status]}${loan.standing ? ` · ${loanStandingLabel[loan.standing]}` : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {editable && (
              <Button asChild variant="outline">
                <Link href={`/emprestimos/${loan.id}/editar`}>Editar</Link>
              </Button>
            )}
            {acceptsPayment(loan.status) && !isDraft && (
              <Button asChild>
                <Link href={`/emprestimos/${loan.id}/pagamento`}>Registrar pagamento</Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={`/pagamentos?loanId=${loan.id}`}>Pagamentos do contrato</Link>
            </Button>
            {canRollover(loan.status) && loan.openEnded !== null && (
              <Button asChild variant="outline">
                <Link href={`/emprestimos/${loan.id}/reforco`}>Reforço</Link>
              </Button>
            )}
            {canRollover(loan.status) &&
              ROLLOVER_LINKS.filter((item) => loan.openEnded === null || item.path !== "renovar").map((item) => (
                <Button key={item.path} asChild variant="outline">
                  <Link href={`/emprestimos/${loan.id}/${item.path}`}>{item.label}</Link>
                </Button>
              ))}
            {canCancelContract(loan.status) && (
              <Button asChild variant="destructive">
                <Link href={`/emprestimos/${loan.id}/cancelar`}>Cancelar contrato</Link>
              </Button>
            )}
          </div>
        }
      />
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {summary.map((item) => (
          <div key={item.label}>
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className="font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>
      {loan.openEnded !== null && (
        <section aria-label="Juros mensais" className="flex flex-col gap-2 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">Juros mensais</h2>
          <p className="text-sm text-muted-foreground">
            Base dos juros: {loan.interestBase === "BASE_DEBT" ? "dívida base (B)" : "saldo atual (A)"} · parcela fixa{" "}
            {money(loan.fixedInstallmentCents ?? 0)}
          </p>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <dt className="text-sm text-muted-foreground">Principal não parcelado</dt>
              <dd className="font-medium">{money(loan.openEnded.unscheduledPrincipalCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Próximo vencimento</dt>
              <dd className="font-medium">
                {loan.openEnded.nextDueDate === null ? "—" : formatDateBr(loan.openEnded.nextDueDate)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Juros / amortização do mês</dt>
              <dd className="font-medium">
                {money(loan.openEnded.nextInterestCents)} / {money(loan.openEnded.nextAmortizationCents)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Fim previsto</dt>
              <dd className="font-medium">
                {loan.openEnded.projectedPayoffDate === null
                  ? "sem fim"
                  : formatDateBr(loan.openEnded.projectedPayoffDate)}
              </dd>
            </div>
          </dl>
          <p className="text-sm text-muted-foreground">
            Juros recebidos: {money(loan.openEnded.interestReceivedCents)} · reforços:{" "}
            {String(loan.openEnded.prepayments.length)}
          </p>
        </section>
      )}
      {scheduled !== null && (
        <section aria-label="Reforço programado" className="flex flex-col gap-2 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">Reforço programado</h2>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <dt className="text-sm text-muted-foreground">Parcela fixa</dt>
              <dd className="font-medium">{money(scheduled.terms.fixedInstallmentCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Reforço</dt>
              <dd className="font-medium">{money(scheduled.terms.scheduledPrepaymentCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Periodicidade do reforço</dt>
              <dd className="font-medium">
                {scheduled.terms.prepaymentEveryPeriods === undefined
                  ? `Meses ${scheduledPositionsOf(scheduled.terms).join(", ")}`
                  : `A cada ${String(scheduled.terms.prepaymentEveryPeriods)} meses`}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Nº de parcelas</dt>
              <dd className="font-medium">{String(scheduled.terms.installmentCount)}</dd>
            </div>
            {scheduled.referenceRateBps !== null && (
              <div>
                <dt className="text-sm text-muted-foreground">Taxa de referência</dt>
                <dd className="font-medium">{`${plain(scheduled.referenceRateBps)}% a.m.`}</dd>
              </div>
            )}
            {!isDraft && (
              <div>
                <dt className="text-sm text-muted-foreground">Juros implícitos (total − principal)</dt>
                <dd className="font-medium">{money(loan.totalCents - loan.principalCents)}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
      {amendment !== null && !amendment.allowed && amendment.detail !== null && (
        <p role="note" className="text-sm text-muted-foreground">
          Edição indisponível: {amendment.detail}
        </p>
      )}
      {children}
      {!isDraft && (
        <DataTable
          columns={scheduled === null ? columns : scheduledColumns}
          rows={loan.installments}
          getRowKey={(i) => String(i.number)}
          emptyText="Sem parcelas."
        />
      )}
    </div>
  );
}
