"use client";

import { useRouter } from "next/navigation";
import type { ReactElement } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/components/treasury/treasury-format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { alertsHrefForDay, type ForecastBar } from "./forecast-data";

const config = {
  expected: { label: "Previsto", color: "var(--chart-2)" },
  received: { label: "Recebido", color: "var(--primary)" },
} satisfies ChartConfig;

export type ForecastChartProps = {
  readonly bars: readonly ForecastBar[];
  readonly expectedCents: number;
  readonly receivedCents: number;
};

const toCents = (value: unknown): number => (typeof value === "number" ? Math.round(value * 100) : 0);

/** Recebimentos dos próximos 14 dias (RF-32): barras previsto x recebido; clicar leva aos alertas do dia. */
export function ForecastChart({ bars, expectedCents, receivedCents }: ForecastChartProps): ReactElement {
  const router = useRouter();
  const openDay = (index: number): void => {
    const bar = bars[index];
    if (bar !== undefined) router.push(alertsHrefForDay(bar.date));
  };
  const hasData = bars.some((bar) => bar.expected > 0 || (bar.received ?? 0) > 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recebimentos: próximos 14 dias</CardTitle>
        <div role="tablist" aria-label="Período" className="text-sm text-muted-foreground">
          <span role="tab" aria-selected="true" className="font-medium text-foreground">
            14 dias
          </span>
        </div>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-3">
        {hasData ? (
          <ChartContainer config={config} className="aspect-auto h-56 w-full min-w-0">
            <BarChart data={[...bars]} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={12} />
              <YAxis hide />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => (
                      <span className="flex w-full justify-between gap-4">
                        <span className="text-muted-foreground">
                          {config[name === "received" ? "received" : "expected"].label}
                        </span>
                        <span className="font-mono font-medium tabular-nums">{formatMoney(toCents(value))}</span>
                      </span>
                    )}
                  />
                }
              />
              <Bar
                dataKey="expected"
                fill="var(--color-expected)"
                radius={3}
                className="cursor-pointer"
                onClick={(_, index) => {
                  openDay(index);
                }}
              />
              <Bar
                dataKey="received"
                fill="var(--color-received)"
                radius={3}
                className="cursor-pointer"
                onClick={(_, index) => {
                  openDay(index);
                }}
              />
            </BarChart>
          </ChartContainer>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhum recebimento previsto nos próximos 14 dias.
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          Previsto {formatMoney(expectedCents)} · Recebido {formatMoney(receivedCents)}
        </p>
      </CardContent>
    </Card>
  );
}
