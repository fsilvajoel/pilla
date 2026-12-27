import { describe, expect, it } from "vitest";
import type { AccountStatementEntry } from "@pilla/schemas";
import { appendStatementPage, STATEMENT_PAGE_SIZE } from "./statement-pages";

function entry(id: string, entryDate: string): AccountStatementEntry {
  return {
    id,
    accountId: "01890a5d-ac96-774b-bcce-b302099a8057",
    type: "CAPITAL_IN",
    component: null,
    amountCents: 1000,
    entryDate,
    justification: null,
    sourceType: null,
    sourceId: null,
    createdAt: "2026-11-20T10:00:00-03:00",
    balanceAfterCents: 1000,
    voided: false,
  };
}

describe("appendStatementPage", () => {
  it("STATEMENT_PAGE_SIZE é 20", () => {
    expect(STATEMENT_PAGE_SIZE).toBe(20);
  });

  it("não adiciona nada quando a página nova não traz itens", () => {
    const current = [entry("a", "2026-11-20")];
    expect(appendStatementPage(current, [])).toEqual(current);
  });

  it("não duplica um id que já está na página atual", () => {
    const current = [entry("a", "2026-11-20"), entry("b", "2026-11-19")];
    const incoming = [entry("a", "2026-11-20"), entry("c", "2026-11-18")];
    expect(appendStatementPage(current, incoming)).toEqual([current[0], current[1], incoming[1]]);
  });

  it("mantém a ordem e não reordena quando várias linhas têm a mesma entryDate", () => {
    const current = [entry("a", "2026-11-20"), entry("b", "2026-11-20")];
    const incoming = [entry("c", "2026-11-20"), entry("d", "2026-11-20")];
    expect(appendStatementPage(current, incoming)).toEqual([current[0], current[1], incoming[0], incoming[1]]);
  });
});
