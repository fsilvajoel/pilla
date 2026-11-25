import { addDays, type IsoDate } from "@pilla/finance";
import type { DashboardForecastResponse } from "@pilla/schemas";

/** Valor em aberto (principal + juros, sem encargos) de uma parcela. */
export type ExpectedInstallment = { readonly dueDate: string; readonly openCents: number };

/** Total recebido em um dia (vem da porta de pagamentos). */
export type ReceivedAmount = { readonly date: string; readonly totalCents: number };

/**
 * Previsão de recebimentos (E17-F01): uma linha por dia corrido de `from` até `from + days − 1`, mesmo com zero.
 * `expectedCents` soma o em aberto das parcelas que vencem no dia; parcela fora da janela é ignorada. Função pura.
 */
export function buildForecast(
  from: IsoDate,
  days: number,
  installments: readonly ExpectedInstallment[],
  received: readonly ReceivedAmount[],
): DashboardForecastResponse {
  const expectedByDate = sumByDate(installments.map((item) => ({ date: item.dueDate, cents: item.openCents })));
  const receivedByDate = sumByDate(received.map((item) => ({ date: item.date, cents: item.totalCents })));
  const rows = Array.from({ length: days }, (_, offset) => {
    const date = addDays(from, offset);
    return { date, expectedCents: expectedByDate.get(date) ?? 0, receivedCents: receivedByDate.get(date) ?? 0 };
  });
  return {
    from,
    to: addDays(from, days - 1),
    days: rows,
    totals: {
      expectedCents: rows.reduce((sum, row) => sum + row.expectedCents, 0),
      receivedCents: rows.reduce((sum, row) => sum + row.receivedCents, 0),
    },
  };
}

function sumByDate(items: readonly { date: string; cents: number }[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const { date, cents } of items) sums.set(date, (sums.get(date) ?? 0) + cents);
  return sums;
}
