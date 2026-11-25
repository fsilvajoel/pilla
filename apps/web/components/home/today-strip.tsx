import type { DashboardTodayResponse } from "@pilla/schemas";
import Link from "next/link";
import type { ReactElement } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/components/treasury/treasury-format";
import { formatWeekdayDate } from "./home-data";

type Tone = "neutral" | "danger" | "warning";

type Tile = {
  readonly label: string;
  readonly origin: string;
  readonly href: string;
  readonly count: number;
  readonly detail: string;
  readonly tone: Tone;
};

const toneClass: Record<Tone, string> = {
  neutral: "",
  danger: "bg-destructive/10 ring-destructive/30",
  warning: "bg-warning ring-warning-foreground/30",
};

const dotClass: Record<Tone, string> = {
  neutral: "bg-primary",
  danger: "bg-destructive",
  warning: "bg-warning-foreground",
};

function tiles(today: DashboardTodayResponse): readonly Tile[] {
  const { dueToday, dueThisWeek, overdue, pendingReview } = today;
  // Encargos só somam quando a lista veio inteira; senão o total seria parcial.
  const charges =
    overdue.items.length === overdue.count
      ? ` · encargos ${formatMoney(overdue.items.reduce((sum, item) => sum + item.lateChargesCents, 0))}`
      : "";
  return [
    {
      label: "Vencendo hoje",
      origin: "Alertas",
      href: "/alertas#alertas-vencendo-hoje",
      count: dueToday.count,
      detail: `${formatMoney(dueToday.totalCents)} a receber`,
      tone: "neutral",
    },
    {
      label: "Vencendo na semana",
      origin: "Alertas",
      href: "/alertas#alertas-vencendo-na-semana",
      count: dueThisWeek.count,
      detail: `${formatMoney(dueThisWeek.totalCents)} até ${formatWeekdayDate(today.weekEndDate)}`,
      tone: "neutral",
    },
    {
      label: "Atrasadas",
      origin: "Alertas",
      href: "/alertas#alertas-atrasadas",
      count: overdue.count,
      detail: `${formatMoney(overdue.totalCents)}${charges}`,
      tone: overdue.count > 0 ? "danger" : "neutral",
    },
    {
      label: "A conferir",
      origin: "Pagamentos",
      href: "/pagamentos?status=PENDING_REVIEW",
      count: pendingReview.count,
      detail: `${formatMoney(pendingReview.totalCents)} aguardando conferência`,
      tone: pendingReview.count > 0 ? "warning" : "neutral",
    },
  ];
}

/** Faixa "hoje" com 4 blocos (RF-50); cada bloco leva à tela de origem. */
export function TodayStrip({ today }: { readonly today: DashboardTodayResponse }): ReactElement {
  return (
    <section aria-label="Hoje" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {tiles(today).map((tile) => (
        <Link
          key={tile.label}
          href={tile.href}
          className="block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Card className={cn("h-full transition-colors hover:ring-2 hover:ring-ring/40", toneClass[tile.tone])}>
            <CardContent className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <span className="flex items-center gap-2 font-medium">
                  <span aria-hidden="true" className={cn("size-2 rounded-full", dotClass[tile.tone])} />
                  {tile.label}
                </span>
                <span className="hidden text-xs text-muted-foreground 2xl:inline">{tile.origin} →</span>
              </div>
              <p className="text-3xl font-semibold tabular-nums">{String(tile.count)}</p>
              <p className="text-sm text-muted-foreground">{tile.detail}</p>
            </CardContent>
          </Card>
        </Link>
      ))}
    </section>
  );
}
