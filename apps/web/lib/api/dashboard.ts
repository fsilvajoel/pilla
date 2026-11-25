import {
  dashboardForecastResponse,
  dashboardPortfolioResponse,
  dashboardTodayResponse,
  type DashboardForecastResponse,
  type DashboardPortfolioResponse,
  type DashboardTodayResponse,
} from "@pilla/schemas";
import { apiFetch } from "./client";

/** GET /dashboard/today (RF-50): parcelas de hoje, da semana e atrasadas, calculadas em Brasília. */
export function getDashboardToday(): Promise<DashboardTodayResponse> {
  return apiFetch({ path: "/dashboard/today", schema: dashboardTodayResponse });
}

/** GET /dashboard/forecast (E17-F01): previsto x recebido por dia, de hoje em Brasília até hoje + days − 1. */
export function getDashboardForecast(days: number): Promise<DashboardForecastResponse> {
  return apiFetch({ path: "/dashboard/forecast", query: { days }, schema: dashboardForecastResponse });
}

/** GET /dashboard/portfolio (E17-F02): saúde da carteira na data de hoje em Brasília. */
export function getDashboardPortfolio(): Promise<DashboardPortfolioResponse> {
  return apiFetch({ path: "/dashboard/portfolio", schema: dashboardPortfolioResponse });
}
