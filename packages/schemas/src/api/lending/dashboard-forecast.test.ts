import { describe, expect, it } from "vitest";
import { dashboardForecastQuery, dashboardForecastResponse } from "./dashboard-forecast";

describe("dashboardForecastQuery", () => {
  it("defaults days to 14", () => {
    expect(dashboardForecastQuery.parse({})).toEqual({ days: 14 });
  });

  it("accepts 7 and 31 and rejects out of range or non integer values", () => {
    expect(dashboardForecastQuery.parse({ days: "7" }).days).toBe(7);
    expect(dashboardForecastQuery.parse({ days: "31" }).days).toBe(31);
    for (const days of ["6", "32", "7.5", "abc", "", "-7", "1e1"]) {
      expect(dashboardForecastQuery.safeParse({ days }).success, days).toBe(false);
    }
  });
});

describe("dashboardForecastResponse", () => {
  it("accepts a well formed body and rejects fractional cents", () => {
    const body = {
      from: "2026-11-20",
      to: "2026-11-20",
      days: [{ date: "2026-11-20", expectedCents: 100, receivedCents: 0 }],
      totals: { expectedCents: 100, receivedCents: 0 },
    };
    expect(dashboardForecastResponse.safeParse(body).success).toBe(true);
    expect(
      dashboardForecastResponse.safeParse({ ...body, totals: { expectedCents: 1.5, receivedCents: 0 } }).success,
    ).toBe(false);
  });
});
