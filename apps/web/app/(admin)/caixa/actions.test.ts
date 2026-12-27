import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ createAccountEntry: vi.fn(), getAccountStatement: vi.fn() }));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api/treasury", () => api);
vi.mock("next/cache", () => cache);

import { ApiProblem } from "@/lib/api/problem";
import type { AccountStatementEntry } from "@pilla/schemas";
import { createEntryAction, loadMoreStatementAction } from "./actions";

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

describe("caixa/actions loadMoreStatementAction", () => {
  const statementItem: AccountStatementEntry = {
    id: "01890a5d-ac96-774b-bcce-b302099a8058",
    accountId: ID,
    type: "CAPITAL_IN",
    component: null,
    amountCents: 1000,
    entryDate: "2026-11-20",
    justification: null,
    sourceType: null,
    sourceId: null,
    createdAt: "2026-11-20T10:00:00-03:00",
    balanceAfterCents: 1000,
    voided: false,
  };

  function statementResponse(items: (typeof statementItem)[], nextCursor: string | null) {
    return {
      accountId: ID,
      from: null,
      to: null,
      openingBalanceCents: 0,
      closingBalanceCents: 1000,
      items,
      nextCursor,
    };
  }

  it("repassa from, to, cursor e limit 20 ao getAccountStatement e devolve items e nextCursor", async () => {
    api.getAccountStatement.mockResolvedValue(statementResponse([statementItem], statementItem.id));
    const result = await loadMoreStatementAction(
      ID,
      "2026-11-01",
      "2026-11-30",
      "01890a5d-ac96-774b-bcce-b302099a8057",
    );
    expect(result).toEqual({ ok: true, items: [statementItem], nextCursor: statementItem.id });
    expect(api.getAccountStatement).toHaveBeenCalledWith(ID, {
      limit: 20,
      from: "2026-11-01",
      to: "2026-11-30",
      cursor: "01890a5d-ac96-774b-bcce-b302099a8057",
    });
  });

  it("accountId inválido devolve ok false sem chamar a API", async () => {
    const result = await loadMoreStatementAction("não é um uuid", undefined, undefined, "abc");
    expect(result.ok).toBe(false);
    expect(api.getAccountStatement).not.toHaveBeenCalled();
  });

  it("cursor vazio devolve ok false sem chamar a API", async () => {
    const result = await loadMoreStatementAction(ID, undefined, undefined, "");
    expect(result.ok).toBe(false);
    expect(api.getAccountStatement).not.toHaveBeenCalled();
  });

  it("cursor com mais de 100 caracteres devolve ok false sem chamar a API", async () => {
    const result = await loadMoreStatementAction(ID, undefined, undefined, "x".repeat(101));
    expect(result.ok).toBe(false);
    expect(api.getAccountStatement).not.toHaveBeenCalled();
  });

  it("API falha devolve ok false com mensagem em pt-BR", async () => {
    api.getAccountStatement.mockRejectedValueOnce(new ApiProblem(500, null));
    const result = await loadMoreStatementAction(ID, undefined, undefined, "abc");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe("Não foi possível carregar a próxima página do extrato. Tente de novo.");
    }
    expect(api.getAccountStatement).toHaveBeenCalled();
  });
});
