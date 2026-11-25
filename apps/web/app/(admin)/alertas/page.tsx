import type { ReactElement } from "react";
import { InstallmentBlocks } from "@/components/alerts/installment-blocks";
import { PendingReviewBlock } from "@/components/alerts/pending-review-block";
import { formatDateBr } from "@/components/loans/loan-actions";
import { PageHeader } from "@/components/shared/page-header";
import { filterBlockByDay, parseDayFilter } from "@/components/home/forecast-data";
import { getDashboardToday } from "@/lib/api/dashboard";

/** Dados do dia: nunca pré-renderizar no build. */
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AlertasPage({ searchParams }: PageProps): Promise<ReactElement> {
  const raw = await searchParams;
  const day = parseDayFilter((Array.isArray(raw.dia) ? raw.dia[0] : raw.dia)?.trim() ?? "");
  const today = await getDashboardToday();
  const { referenceDate, pendingReview } = today;
  const dueToday = day === null ? today.dueToday : filterBlockByDay(today.dueToday, day);
  const dueThisWeek = day === null ? today.dueThisWeek : filterBlockByDay(today.dueThisWeek, day);
  const overdue = day === null ? today.overdue : filterBlockByDay(today.overdue, day);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Alertas"
        description={
          day === null
            ? `Parcelas em ${formatDateBr(referenceDate)} (hoje em Brasília)`
            : `Parcelas com vencimento em ${formatDateBr(day)}`
        }
      />
      <InstallmentBlocks dueToday={dueToday} dueThisWeek={dueThisWeek} overdue={overdue} />
      <PendingReviewBlock {...pendingReview} />
    </div>
  );
}
