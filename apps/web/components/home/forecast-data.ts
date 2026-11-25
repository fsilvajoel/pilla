import type { DashboardForecastResponse } from "@pilla/schemas";

/** Dias da janela do gráfico na tela inicial (aba "14 dias"). */
export const FORECAST_WINDOW_DAYS = 14;

/** Uma barra dupla do gráfico: valores em reais para o eixo; `received` nulo em dia futuro (só previsto, A1). */
export type ForecastBar = {
  readonly date: string;
  readonly label: string;
  readonly expected: number;
  readonly received: number | null;
};

/** "2026-11-25" vira "25/11". */
export function formatDayMonth(isoDate: string): string {
  const [, month = "", day = ""] = isoDate.split("-");
  return `${day}/${month}`;
}

/** Pontos-base em % com 1 casa e vírgula (A3): 1234 vira "12,3%". */
export function formatBpsOneDecimal(bps: number): string {
  return `${(bps / 100).toFixed(1).replace(".", ",")}%`;
}

/** Barras do gráfico: de hoje em diante só previsto; hoje mostra recebido e previsto. */
export function toForecastBars(forecast: DashboardForecastResponse): readonly ForecastBar[] {
  return forecast.days.map((day) => ({
    date: day.date,
    label: formatDayMonth(day.date),
    expected: day.expectedCents / 100,
    received: day.date > forecast.from ? null : day.receivedCents / 100,
  }));
}

/** Link da barra: alertas filtrados pelo dia (A2). */
export function alertsHrefForDay(isoDate: string): string {
  return `/alertas?dia=${isoDate}`;
}

/** Valida o filtro `dia` da URL: só AAAA-MM-DD; qualquer outra coisa vira sem filtro. */
export function parseDayFilter(raw: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

/** Mantém só as parcelas do bloco que vencem no dia, refazendo contagem e total. */
export function filterBlockByDay<T extends { readonly dueDate: string; readonly openCents: number }>(
  block: { readonly count: number; readonly totalCents: number; readonly items: readonly T[] },
  day: string,
): { readonly count: number; readonly totalCents: number; readonly items: readonly T[] } {
  const items = block.items.filter((item) => item.dueDate === day);
  return { count: items.length, totalCents: items.reduce((sum, item) => sum + item.openCents, 0), items };
}
