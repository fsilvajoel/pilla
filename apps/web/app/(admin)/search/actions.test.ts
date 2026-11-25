// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { searchAll } from "@/lib/api/search";
import { searchAction } from "./actions";

vi.mock("@/lib/api/search", () => ({ searchAll: vi.fn() }));

const searchAllMock = vi.mocked(searchAll);

beforeEach(() => {
  searchAllMock.mockReset();
});

describe("searchAction", () => {
  it("não chama a API com menos de 2 caracteres", async () => {
    expect(await searchAction(" a ")).toEqual({ ok: true, results: [] });
    expect(searchAllMock).not.toHaveBeenCalled();
  });

  it("busca com a consulta aparada", async () => {
    const results = [
      { kind: "person" as const, id: "0190a000-0000-7000-8000-000000000001", label: "Ana", detail: "—" },
    ];
    searchAllMock.mockResolvedValue(results);
    expect(await searchAction(" ana ")).toEqual({ ok: true, results });
    expect(searchAllMock).toHaveBeenCalledWith("ana");
  });

  it("devolve falha sem vazar o erro", async () => {
    searchAllMock.mockRejectedValue(new Error("boom"));
    expect(await searchAction("ana")).toEqual({ ok: false });
  });
});
