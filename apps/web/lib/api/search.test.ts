// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchAll } from "./search";

const body = {
  results: [
    { kind: "person", id: "0190a000-0000-7000-8000-000000000001", label: "Ana Souza", detail: "CPF final 725" },
    { kind: "loan", id: "0190a000-0000-7000-8000-000000000002", label: "EMP-0001", detail: "Ana Souza · Ativo" },
  ],
};

const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  vi.stubEnv("PILLA_API_URL", "http://api.test");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), { status: 200 })));
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("search client", () => {
  it("searchAll faz GET /search?q= e devolve a lista de resultados", async () => {
    expect(await searchAll("ana")).toEqual(body.results);
    expect(fetchMock.mock.calls[0]?.[0].toString()).toBe("http://api.test/search?q=ana");
  });

  it("codifica a consulta na URL", async () => {
    await searchAll("ana & cia");
    expect(fetchMock.mock.calls[0]?.[0].searchParams.get("q")).toBe("ana & cia");
  });

  it("recusa resposta fora do schema", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ results: [{}] }), { status: 200 })),
    );
    await expect(searchAll("ana")).rejects.toThrow();
  });
});
