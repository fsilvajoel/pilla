// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDashboardForecast, getDashboardPortfolio, getDashboardToday } from "./dashboard";

const empty = { count: 0, totalCents: 0, items: [] };
const today = {
  referenceDate: "2026-11-24",
  weekEndDate: "2026-12-01",
  dueToday: empty,
  dueThisWeek: empty,
  overdue: empty,
  pendingReview: empty,
};

const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  vi.stubEnv("PILLA_API_URL", "http://api.test");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(today), { status: 200 })));
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("dashboard client", () => {
  it("getDashboardToday faz GET /dashboard/today e parseia a resposta", async () => {
    expect(await getDashboardToday()).toEqual(today);
    expect(fetchMock.mock.calls[0]?.[0].toString()).toBe("http://api.test/dashboard/today");
    expect(fetchMock.mock.calls[0]?.[1].method ?? "GET").toBe("GET");
  });

  it("recusa resposta fora do schema", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ ...today, extra: 1 }), { status: 200 })),
    );
    await expect(getDashboardToday()).rejects.toThrow();
  });

  it("getDashboardForecast faz GET /dashboard/forecast com days e parseia", async () => {
    const forecast = {
      from: "2026-11-25",
      to: "2026-12-08",
      days: [{ date: "2026-11-25", expectedCents: 1000, receivedCents: 500 }],
      totals: { expectedCents: 1000, receivedCents: 500 },
    };
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(forecast), { status: 200 })));
    expect(await getDashboardForecast(14)).toEqual(forecast);
    expect(fetchMock.mock.calls[0]?.[0].toString()).toBe("http://api.test/dashboard/forecast?days=14");
  });

  it("getDashboardForecast recusa resposta fora do schema", async () => {
    await expect(getDashboardForecast(14)).rejects.toThrow();
  });

  it("getDashboardPortfolio faz GET /dashboard/portfolio e parseia", async () => {
    const bucket = { count: 1, outstandingCents: 100 };
    const portfolio = {
      standing: { current: bucket, partial: bucket, overdue: bucket },
      delinquencyBps: 1234,
      averageDaysOverdue: 9,
      paidOffThisMonth: { count: 4 },
      endingSoon: { count: 6, days: 30 },
      openEnded: {
        loanCount: 2,
        recurringInterestCents: 600000,
        prepaymentsThisMonth: { count: 1, amountCents: 500000 },
        interestOnlyWithoutPrepayment: [],
      },
    };
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(portfolio), { status: 200 })));
    expect(await getDashboardPortfolio()).toEqual(portfolio);
    expect(fetchMock.mock.calls[0]?.[0].toString()).toBe("http://api.test/dashboard/portfolio");
  });

  it("getDashboardPortfolio recusa resposta fora do schema", async () => {
    await expect(getDashboardPortfolio()).rejects.toThrow();
  });
});
