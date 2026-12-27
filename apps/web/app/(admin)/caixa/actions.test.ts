import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ createAccountEntry: vi.fn() }));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api/treasury", () => api);
vi.mock("next/cache", () => cache);

import { createEntryAction } from "./actions";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const entry = { type: "CAPITAL_IN", amountCents: 1000, entryDate: "2026-11-20" };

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
});
