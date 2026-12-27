import type { ReactElement } from "react";
import { BlockError } from "@/components/home/block-error";
import { CollectFirst } from "@/components/home/collect-first";
import { HomeHeader } from "@/components/home/home-header";
import { settle } from "@/components/home/home-data";
import { KpiRow } from "@/components/home/kpi-row";
import { ForecastChart } from "@/components/home/forecast-chart";
import { FORECAST_WINDOW_DAYS, toForecastBars } from "@/components/home/forecast-data";
import { PortfolioHealth } from "@/components/home/portfolio-health";
import { RecentEntries } from "@/components/home/recent-entries";
import { ReviewList } from "@/components/home/review-list";
import { TodayStrip } from "@/components/home/today-strip";
import { getMe } from "@/lib/api/auth";
import { getDashboardForecast, getDashboardPortfolio, getDashboardToday } from "@/lib/api/dashboard";
import { getTreasurySummary } from "@/lib/api/treasury";
import { loadRecentEntries } from "@/lib/recent-entries";

/** Dados do dia: nunca pré-renderizar no build. */
export const dynamic = "force-dynamic";

/** Painel inicial do administrador (E17-F04, RF-32, RF-50): uma consulta por bloco, em paralelo (D6). */
export default async function HomePage(): Promise<ReactElement> {
  const now = new Date();
  const [me, today, summary, entries, forecast, portfolio] = await Promise.all([
    settle(getMe()),
    settle(getDashboardToday()),
    settle(getTreasurySummary()),
    settle(loadRecentEntries()),
    settle(getDashboardForecast(FORECAST_WINDOW_DAYS)),
    settle(getDashboardPortfolio()),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <HomeHeader now={now} username={me.ok ? me.data.username : null} />
      {today.ok ? <TodayStrip today={today.data} /> : <BlockError what="os alertas de hoje" />}
      {summary.ok ? <KpiRow summary={summary.data} /> : <BlockError what="os indicadores do caixa" />}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr] lg:gap-6">
        {forecast.ok ? (
          <ForecastChart
            bars={toForecastBars(forecast.data)}
            expectedCents={forecast.data.totals.expectedCents}
            receivedCents={forecast.data.totals.receivedCents}
          />
        ) : (
          <BlockError what="os recebimentos dos próximos dias" />
        )}
        {portfolio.ok ? <PortfolioHealth portfolio={portfolio.data} /> : <BlockError what="a saúde da carteira" />}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr] lg:gap-6">
        {today.ok ? <CollectFirst items={today.data.overdue.items} /> : <BlockError what="as parcelas atrasadas" />}
        <div className="flex flex-col gap-4 lg:gap-6">
          {today.ok ? (
            <ReviewList items={today.data.pendingReview.items} />
          ) : (
            <BlockError what="os pagamentos a conferir" />
          )}
          {entries.ok ? <RecentEntries entries={entries.data} /> : <BlockError what="as últimas movimentações" />}
        </div>
      </div>
    </div>
  );
}
