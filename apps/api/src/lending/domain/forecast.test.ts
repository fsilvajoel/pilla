import { isoDate } from "@pilla/finance";
import { describe, expect, it } from "vitest";
import { buildForecast } from "./forecast";

const FROM = isoDate("2026-11-20");

describe("buildForecast", () => {
  it("returns every day of the window with zeros when there is nothing", () => {
    const result = buildForecast(FROM, 7, [], []);
    expect(result.from).toBe("2026-11-20");
    expect(result.to).toBe("2026-11-26");
    expect(result.days).toHaveLength(7);
    expect(result.days.every((day) => day.expectedCents === 0 && day.receivedCents === 0)).toBe(true);
    expect(result.totals).toEqual({ expectedCents: 0, receivedCents: 0 });
  });

  it("sums installments due on the same day and ignores the ones outside the window", () => {
    const result = buildForecast(
      FROM,
      7,
      [
        { dueDate: "2026-11-22", openCents: 1000 },
        { dueDate: "2026-11-22", openCents: 250 },
        { dueDate: "2026-11-19", openCents: 999 },
        { dueDate: "2026-11-27", openCents: 999 },
      ],
      [],
    );
    expect(result.days.find((day) => day.date === "2026-11-22")?.expectedCents).toBe(1250);
    expect(result.totals.expectedCents).toBe(1250);
  });

  it("adds received amounts per day and totals match the sum of days", () => {
    const result = buildForecast(
      FROM,
      7,
      [{ dueDate: "2026-11-21", openCents: 500 }],
      [
        { date: "2026-11-20", totalCents: 300 },
        { date: "2026-12-30", totalCents: 700 },
      ],
    );
    expect(result.days[0]).toEqual({ date: "2026-11-20", expectedCents: 0, receivedCents: 300 });
    expect(result.totals).toEqual({ expectedCents: 500, receivedCents: 300 });
  });
});
