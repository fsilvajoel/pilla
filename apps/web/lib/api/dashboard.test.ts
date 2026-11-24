// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDashboardToday } from "./dashboard";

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
});
