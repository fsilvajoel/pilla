import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listAccounts: vi.fn(),
  getAccountStatement: vi.fn(),
}));
vi.mock("@/lib/api/treasury", () => api);

import type { AccountStatementEntry } from "@pilla/schemas";
import { loadRecentEntries } from "./recent-entries";

const ACTIVE_ACCOUNT_ID = "01890a5d-ac96-774b-bcce-b302099a8001";
const INACTIVE_ACCOUNT_ID = "01890a5d-ac96-774b-bcce-b302099a8002";

function account(id: string, active: boolean) {
  return { id, name: "Caixa", active, balanceCents: 1000 };
}

function entry(id: string, amountCents: number): AccountStatementEntry {
  return {
    id,
    accountId: ACTIVE_ACCOUNT_ID,
    type: "CAPITAL_IN",
    component: null,
    amountCents,
    entryDate: "2026-11-20",
    justification: null,
    sourceType: null,
    sourceId: null,
    createdAt: "2026-11-20T10:00:00Z",
    balanceAfterCents: 1000,
    voided: false,
  };
}

/** Oito lançamentos do mais novo para o mais antigo, como a API devolve. */
const entries8 = [
  entry("n-8", 1000),
  entry("n-7", -500),
  entry("n-6", 2000),
  entry("n-5", -250),
  entry("n-4", 3000),
  entry("n-3", -100),
  entry("n-2", 4000),
  entry("n-1", -50),
];

function statementResponse(items: AccountStatementEntry[]) {
  return {
    accountId: ACTIVE_ACCOUNT_ID,
    from: null,
    to: null,
    items,
    nextCursor: null,
    openingBalanceCents: 0,
    closingBalanceCents: 0,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("lib/recent-entries", () => {
  it("returns the first five in received order (newest first)", async () => {
    api.listAccounts.mockResolvedValue({ items: [account(ACTIVE_ACCOUNT_ID, true)] });
    api.getAccountStatement.mockResolvedValue(statementResponse(entries8));

    const result = await loadRecentEntries();

    expect(result).toEqual(entries8.slice(0, 5));
    expect(api.getAccountStatement).toHaveBeenCalledTimes(1);
    expect(api.getAccountStatement).toHaveBeenCalledWith(ACTIVE_ACCOUNT_ID, { limit: 5 });
  });

  it("returns an empty list without calling the statement when there is no active account", async () => {
    api.listAccounts.mockResolvedValue({ items: [account(INACTIVE_ACCOUNT_ID, false)] });

    const result = await loadRecentEntries();

    expect(result).toEqual([]);
    expect(api.getAccountStatement).not.toHaveBeenCalled();
  });

  it("ignores inactive accounts and uses the first active one", async () => {
    api.listAccounts.mockResolvedValue({
      items: [account(INACTIVE_ACCOUNT_ID, false), account(ACTIVE_ACCOUNT_ID, true)],
    });
    api.getAccountStatement.mockResolvedValue(statementResponse([]));

    await loadRecentEntries();

    expect(api.getAccountStatement).toHaveBeenCalledTimes(1);
    expect(api.getAccountStatement).toHaveBeenCalledWith(ACTIVE_ACCOUNT_ID, { limit: 5 });
  });
});
