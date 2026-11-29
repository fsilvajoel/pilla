import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ createAccountEntry: vi.fn(), setAccountPixKey: vi.fn() }));
const people = vi.hoisted(() => ({ getPerson: vi.fn() }));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api/treasury", () => api);
vi.mock("@/lib/api/people", () => people);
vi.mock("next/cache", () => cache);

import { ApiProblem } from "@/lib/api/problem";
import { createEntryAction, listPersonPixKeysAction, setAccountPixKeyAction } from "./actions";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const entry = { type: "CAPITAL_IN", amountCents: 1000, entryDate: "2026-11-20" };

function failed<T extends { ok: boolean }>(result: T): Extract<T, { ok: false }> {
  if (result.ok) throw new Error("esperava falha");
  return result as Extract<T, { ok: false }>;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("caixa/actions", () => {
  it("grava o lançamento com a chave de idempotência e revalida /caixa", async () => {
    api.createAccountEntry.mockResolvedValue({ id: ID });
    const result = await createEntryAction(ID, entry, "chave");
    expect(result).toEqual({ ok: true, data: { id: ID } });
    expect(api.createAccountEntry).toHaveBeenCalledWith(ID, entry, "chave");
    expect(cache.revalidatePath).toHaveBeenCalledWith("/caixa");
  });

  it("entrada inválida volta com erro por campo e não chama a API", async () => {
    const result = await createEntryAction(ID, { type: "X", amountCents: -1 }, "chave");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("VALIDATION_FAILED");
      expect(Object.keys(result.fieldErrors).length).toBeGreaterThan(0);
    }
    expect(api.createAccountEntry).not.toHaveBeenCalled();
  });

  it("conta inexistente vira mensagem própria; erro interno não vaza", async () => {
    api.createAccountEntry.mockRejectedValueOnce(
      new ApiProblem(404, { title: "Erro", status: 404, detail: "x", code: "NOT_FOUND" }),
    );
    const notFound = await createEntryAction(ID, entry, "chave");
    expect(failed(notFound).message).toBe("Conta não encontrada.");
    api.createAccountEntry.mockRejectedValueOnce(new Error("stack interno"));
    const generic = await createEntryAction(ID, entry, "chave");
    expect(failed(generic).message).not.toContain("stack");
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("caixa/actions: chave Pix da conta (RF-67)", () => {
  it("vincula a chave com a versão e revalida /caixa", async () => {
    api.setAccountPixKey.mockResolvedValue({ id: ID });
    expect(await setAccountPixKeyAction(ID, 3, ID)).toEqual({ ok: true });
    expect(api.setAccountPixKey).toHaveBeenCalledWith(ID, 3, { pixKeyId: ID });
    expect(cache.revalidatePath).toHaveBeenCalledWith("/caixa");
  });

  it("null desvincula", async () => {
    api.setAccountPixKey.mockResolvedValue({ id: ID });
    expect(await setAccountPixKeyAction(ID, 3, null)).toEqual({ ok: true });
    expect(api.setAccountPixKey).toHaveBeenCalledWith(ID, 3, { pixKeyId: null });
  });

  it("id inválido não chama a API", async () => {
    expect(failed(await setAccountPixKeyAction(ID, 3, "x")).code).toBe("VALIDATION_FAILED");
    expect(api.setAccountPixKey).not.toHaveBeenCalled();
  });

  it("erro 4xx da API vira texto em pt-BR sem lançar", async () => {
    api.setAccountPixKey.mockRejectedValue(
      new ApiProblem(409, { title: "VERSION_CONFLICT", status: 409, detail: "x", code: "VERSION_CONFLICT" }),
    );
    const result = failed(await setAccountPixKeyAction(ID, 3, ID));
    expect(result.code).toBe("VERSION_CONFLICT");
    expect(result.message).toBe("A conta mudou. Recarregue a tela e tente de novo.");
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("caixa/actions: chaves da pessoa (RF-67)", () => {
  it("devolve as chaves da pessoa", async () => {
    people.getPerson.mockResolvedValue({ pixKeys: [{ id: ID }] });
    expect(await listPersonPixKeysAction(ID)).toEqual([{ id: ID }]);
  });

  it("falha da API vira lista vazia", async () => {
    people.getPerson.mockRejectedValue(new Error("falhou"));
    expect(await listPersonPixKeysAction(ID)).toEqual([]);
  });

  it("id inválido não chama a API", async () => {
    expect(await listPersonPixKeysAction("x")).toEqual([]);
    expect(people.getPerson).not.toHaveBeenCalled();
  });
});
