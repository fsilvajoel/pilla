import { z } from "zod";
import { centsSchema, isoDateSchema } from "../../common";

/** Janela da previsão em dias corridos: padrão 14, de 7 a 31 (E17-F01). */
export const FORECAST_DEFAULT_DAYS = 14;
export const FORECAST_MIN_DAYS = 7;
export const FORECAST_MAX_DAYS = 31;

/** Query de GET /dashboard/forecast: `days` vem como texto na URL, só dígitos (nada de "7.5" ou "1e1"). */
export const dashboardForecastQuery = z.strictObject({
  days: z
    .string()
    .max(3)
    .refine((text) => text !== "" && Array.from(text).every((char) => "0123456789".includes(char)))
    .transform((text) => Number(text))
    .pipe(z.int().min(FORECAST_MIN_DAYS).max(FORECAST_MAX_DAYS))
    .default(FORECAST_DEFAULT_DAYS),
});
export type DashboardForecastQuery = z.infer<typeof dashboardForecastQuery>;

export const forecastDaySchema = z.strictObject({
  date: isoDateSchema,
  /** Principal e juros em aberto das parcelas que vencem no dia (sem encargos de atraso). */
  expectedCents: centsSchema,
  /** Pagamentos CONFIRMED com data de pagamento no dia; 0 em dias futuros. */
  receivedCents: centsSchema,
});
export type ForecastDay = z.infer<typeof forecastDaySchema>;

/** Resposta 200 de GET /dashboard/forecast (E17-F01): de hoje em Brasília até hoje + days − 1, todos os dias presentes (ADR-0005). */
export const dashboardForecastResponse = z.strictObject({
  from: isoDateSchema,
  to: isoDateSchema,
  days: z.array(forecastDaySchema),
  totals: z.strictObject({ expectedCents: centsSchema, receivedCents: centsSchema }),
});
export type DashboardForecastResponse = z.infer<typeof dashboardForecastResponse>;
