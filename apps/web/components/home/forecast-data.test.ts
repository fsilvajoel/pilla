import type { DashboardForecastResponse } from "@pilla/schemas";
import { describe, expect, it } from "vitest";
import { filterBlockByDay, parseDayFilter, toForecastBars } from "./forecast-data";

describe("toForecastBars", () => {
  const forecast: DashboardForecastResponse = {
    from: "2026-11-25",
    to: "2026-11-26",
    days: [
      { date: "2026-11-25", expectedCents: 10_050, receivedCents: 5000 },
      { date: "2026-11-26", expectedCents: 2000, receivedCents: 0 },
    ],
    totals: { expectedCents: 12_050, receivedCents: 5000 },
  };

  it("hoje traz recebido e previsto; dias futuros só previsto", () => {
    expect(toForecastBars(forecast)).toEqual([
      { date: "2026-11-25", label: "25/11", expected: 100.5, received: 50 },
      { date: "2026-11-26", label: "26/11", expected: 20, received: null },
    ]);
  });
});

describe("datas", () => {
  it("parseDayFilter aceita só AAAA-MM-DD", () => {
    expect(parseDayFilter("2026-11-25")).toBe("2026-11-25");
    expect(parseDayFilter("")).toBeNull();
    expect(parseDayFilter("25/11")).toBeNull();
  });
});

describe("filterBlockByDay", () => {
  it("filtra pelo vencimento e refaz contagem e total", () => {
    const block = {
      count: 3,
      totalCents: 600,
      items: [
        { dueDate: "2026-11-25", openCents: 100 },
        { dueDate: "2026-11-26", openCents: 200 },
        { dueDate: "2026-11-25", openCents: 300 },
      ],
    };
    expect(filterBlockByDay(block, "2026-11-25")).toEqual({
      count: 2,
      totalCents: 400,
      items: [block.items[0], block.items[2]],
    });
    expect(filterBlockByDay(block, "2026-12-01")).toEqual({ count: 0, totalCents: 0, items: [] });
  });
});
