"use client";

import { useState, type ReactElement } from "react";
import type { AccountStatementEntry } from "@pilla/schemas";
import { appendStatementPage } from "./statement-pages";
import { StatementTable } from "./statement-table";
import { Button } from "@/components/ui/button";

export type StatementListProps = {
  readonly initialEntries: readonly AccountStatementEntry[];
  readonly initialCursor: string | null;
  readonly accountId: string;
  readonly from: string;
  readonly to: string;
  readonly loadMore: (
    accountId: string,
    from: string,
    to: string,
    cursor: string | null,
  ) => Promise<
    | { readonly ok: true; readonly items: readonly AccountStatementEntry[]; readonly nextCursor: string | null }
    | { readonly ok: false; readonly message: string }
  >;
};

/** "Carregar mais" do extrato: acrescenta a página abaixo da lista atual, sem substituí-la (RF-31). */
export function StatementList({
  initialEntries,
  initialCursor,
  accountId,
  from,
  to,
  loadMore,
}: StatementListProps): ReactElement {
  const [entries, setEntries] = useState<readonly AccountStatementEntry[]>(initialEntries);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLoadMore(): Promise<void> {
    // ignora clique enquanto carrega (sem requisição dupla) e quando não há cursor
    if (busy || cursor === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await loadMore(accountId, from, to, cursor);
      if (result.ok) {
        setEntries((current) => appendStatementPage(current, result.items));
        setCursor(result.nextCursor);
      } else {
        setError(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  const canLoadMore = cursor !== null;

  return (
    <>
      <StatementTable entries={entries} />
      {error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {canLoadMore && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              void handleLoadMore();
            }}
          >
            {busy ? "Carregando…" : "Carregar mais"}
          </Button>
        </div>
      )}
    </>
  );
}
