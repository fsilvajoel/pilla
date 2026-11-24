import { Controller, Get, Inject, Query } from "@nestjs/common";
import {
  dashboardForecastQuery,
  type DashboardForecastQuery,
  type DashboardForecastResponse,
  type DashboardTodayResponse,
} from "@pilla/schemas";
import { ZodValidationPipe } from "../../core/http/zod-validation.pipe";
import { DashboardService } from "../application/dashboard-service";

// Só delega: o agrupamento mora em application/dashboard-today.ts.
@Controller("dashboard")
export class DashboardController {
  private readonly service: DashboardService;

  constructor(@Inject(DashboardService) service: DashboardService) {
    this.service = service;
  }

  @Get("today")
  today(): Promise<DashboardTodayResponse> {
    return this.service.today();
  }

  @Get("forecast")
  forecast(
    @Query(new ZodValidationPipe<DashboardForecastQuery>(dashboardForecastQuery)) query: DashboardForecastQuery,
  ): Promise<DashboardForecastResponse> {
    return this.service.forecast(query.days);
  }
}
