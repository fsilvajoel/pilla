import type { TreasurySummaryResponse } from "@pilla/schemas";
import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatBps, formatMoney } from "@/components/treasury/treasury-format";

type Kpi = { readonly label: string; readonly value: string; readonly href: string; readonly extra: ReactNode };

const hint = (text: string): ReactElement => <span className="text-sm text-muted-foreground">{text}</span>;

/** Barra de capital comprometido, com tokens do tema (sem cor solta). */
function CommittedBar({ bps }: { readonly bps: number }): ReactElement {
  return (
    <div
      role="progressbar"
      aria-label="Capital comprometido"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(bps / 100)}
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${String(Math.min(bps, 10_000) / 100)}%` }} />
    </div>
  );
}

function kpis(summary: TreasurySummaryResponse): readonly Kpi[] {
  const limit =
    summary.maxCommittedBps === null
      ? "Sem limite de referência"
      : `Limite de referência ${formatBps(summary.maxCommittedBps)}`;
  return [
    { label: "Caixa disponível", value: formatMoney(summary.cashCents), href: "/caixa", extra: hint("Conta base") },
    {
      label: "Emprestado (saldo devedor)",
      value: formatMoney(summary.lentCents),
      href: "/emprestimos",
      extra: hint("Capital em contratos ativos"),
    },
    {
      label: "Capital comprometido",
      value: formatBps(summary.committedBps),
      href: "/caixa",
      extra: (
        <>
          {summary.committedBps === null ? null : <CommittedBar bps={summary.committedBps} />}
          {hint(`${limit} · disponível ${formatBps(summary.availableBps)}`)}
        </>
      ),
    },
    {
      label: "Previsão do mês",
      value: formatMoney(summary.forecastCents),
      href: `/caixa?month=${summary.month}`,
      extra: hint(`Recuperado no mês ${formatMoney(summary.recoveredCents)}`),
    },
    {
      label: "Juros + encargos no mês",
      value: formatMoney(summary.interestReceivedCents + summary.lateChargesReceivedCents),
      href: `/caixa?month=${summary.month}`,
      extra: hint(`Perdas ${formatMoney(summary.lossesCents)}`),
    },
  ];
}

/** 5 indicadores da tesouraria (RF-32); cada um leva ao Caixa ou aos empréstimos. */
export function KpiRow({ summary }: { readonly summary: TreasurySummaryResponse }): ReactElement {
  return (
    <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
      {kpis(summary).map((kpi, index) => (
        <Link
          key={kpi.label}
          href={kpi.href}
          className={cn(
            "block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            index === 0 && "col-span-2 lg:col-span-1",
          )}
        >
          <Card size="sm" className="h-full transition-colors hover:ring-2 hover:ring-ring/40">
            <CardContent className="flex flex-col gap-1.5">
              <span className="text-sm text-muted-foreground">{kpi.label}</span>
              <span className="text-xl font-semibold tabular-nums">{kpi.value}</span>
              {kpi.extra}
            </CardContent>
          </Card>
        </Link>
      ))}
    </section>
  );
}
