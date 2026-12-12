import { ONLY_INTEREST_MONTHS, type DashboardPortfolioResponse } from "@pilla/schemas";
import Link from "next/link";
import type { ReactElement } from "react";
import { formatMoney } from "@/components/treasury/treasury-format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBpsOneDecimal } from "./forecast-data";

type Segment = {
  readonly key: "current" | "partial" | "overdue";
  readonly label: string;
  readonly variant: "success" | "warning" | "destructive";
  readonly bar: string;
};

const segments: readonly Segment[] = [
  { key: "current", label: "Em dia", variant: "success", bar: "bg-success-foreground" },
  { key: "partial", label: "Parcial", variant: "warning", bar: "bg-warning-foreground" },
  { key: "overdue", label: "Em atraso", variant: "destructive", bar: "bg-destructive" },
];

/** Juros mensais com reforço (RF-26, RFC-006 §3.16): juros recorrentes, reforços do mês e contratos parados. */
function OpenEndedBlock({ openEnded }: { readonly openEnded: DashboardPortfolioResponse["openEnded"] }): ReactElement {
  return (
    <div className="flex flex-col gap-2 border-t pt-3 text-sm">
      <h3 className="font-semibold">Juros mensais</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 tabular-nums">
        <dt>Contratos</dt>
        <dd className="font-semibold">{openEnded.loanCount}</dd>
        <dt>Juros recorrentes/mês</dt>
        <dd className="font-semibold">{formatMoney(openEnded.recurringInterestCents)}</dd>
        <dt>Reforços no mês</dt>
        <dd className="font-semibold">
          {openEnded.prepaymentsThisMonth.count} · {formatMoney(openEnded.prepaymentsThisMonth.amountCents)}
        </dd>
      </dl>
      {openEnded.interestOnlyWithoutPrepayment.length > 0 && (
        <>
          <p className="text-muted-foreground">
            Só juros há {ONLY_INTEREST_MONTHS}+ meses, sem reforço (vale conversar):
          </p>
          <ul className="flex flex-col gap-1">
            {openEnded.interestOnlyWithoutPrepayment.map((item) => (
              <li key={item.loanId}>
                <Link href={`/emprestimos/${item.loanId}`} className="text-primary hover:underline">
                  {item.loanNumber}
                </Link>{" "}
                <span className="text-muted-foreground">({item.monthsSinceLastPrepayment} meses)</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Saúde da carteira (RF-32): situação dos contratos ativos, inadimplência, atraso médio, quitados e a vencer. */
export function PortfolioHealth({ portfolio }: { readonly portfolio: DashboardPortfolioResponse }): ReactElement {
  const total = segments.reduce((sum, { key }) => sum + portfolio.standing[key].count, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Saúde da carteira</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {total === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhum contrato ativo ainda.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{total} contratos ativos por situação</p>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
              {segments.map(({ key, bar }) => (
                <span key={key} className={bar} style={{ flexGrow: portfolio.standing[key].count }} />
              ))}
            </div>
            <ul className="flex flex-col gap-2 text-sm tabular-nums">
              {segments.map(({ key, label, variant }) => (
                <li key={key} className="grid grid-cols-[1fr_auto_auto] items-center gap-3">
                  <span>
                    <Badge variant={variant}>{label}</Badge>
                  </span>
                  <span>{portfolio.standing[key].count}</span>
                  <span className="min-w-24 text-right text-muted-foreground">
                    {formatMoney(portfolio.standing[key].outstandingCents)}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 border-t pt-3 text-sm tabular-nums">
              <dt>Inadimplência (saldo em atraso)</dt>
              <dd className="font-semibold text-destructive">{formatBpsOneDecimal(portfolio.delinquencyBps)}</dd>
              <dt>Atraso médio</dt>
              <dd className="font-semibold">{portfolio.averageDaysOverdue} dias</dd>
              <dt>Quitados no mês</dt>
              <dd className="font-semibold">{portfolio.paidOffThisMonth.count}</dd>
              <dt>Terminam em {portfolio.endingSoon.days} dias</dt>
              <dd>
                <Link href="/emprestimos?status=ACTIVE" className="font-semibold text-primary hover:underline">
                  {portfolio.endingSoon.count} contratos →
                </Link>
              </dd>
            </dl>
            {portfolio.openEnded.loanCount > 0 && <OpenEndedBlock openEnded={portfolio.openEnded} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}
