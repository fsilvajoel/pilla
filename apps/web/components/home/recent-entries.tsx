import type { AccountStatementEntry } from "@pilla/schemas";
import { ArrowDown, ArrowUp, Repeat } from "lucide-react";
import Link from "next/link";
import type { ReactElement } from "react";
import { formatDateBr } from "@/components/loans/loan-actions";
import { formatMoney } from "@/components/treasury/treasury-format";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ledgerComponentLabel, ledgerEntryTypeLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Extrato é do mais antigo ao mais novo: pega os `count` últimos, o mais novo primeiro. */
export function latestEntries(
  entries: readonly AccountStatementEntry[],
  count: number,
): readonly AccountStatementEntry[] {
  return entries.slice(-count).reverse();
}

function EntryIcon({ entry }: { readonly entry: AccountStatementEntry }): ReactElement {
  const Icon =
    entry.type === "REVERSAL" || entry.type === "ADJUSTMENT" ? Repeat : entry.amountCents < 0 ? ArrowDown : ArrowUp;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg",
        entry.amountCents < 0 ? "bg-muted text-foreground" : "bg-accent text-accent-foreground",
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

/** "Últimas movimentações" do Caixa (RF-31): 5 lançamentos mais recentes da conta base. */
export function RecentEntries({ entries }: { readonly entries: readonly AccountStatementEntry[] }): ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Últimas movimentações</CardTitle>
        <CardAction>
          <Link href="/caixa" className="text-sm font-medium text-primary-foreground hover:underline">
            Extrato →
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma movimentação recente.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <EntryIcon entry={entry} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {entry.sourceType === "LOAN" && entry.sourceId !== null ? (
                      <Link href={`/emprestimos/${entry.sourceId}`} className="hover:underline">
                        {ledgerEntryTypeLabel[entry.type]}
                      </Link>
                    ) : (
                      ledgerEntryTypeLabel[entry.type]
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatDateBr(entry.entryDate)}
                    {entry.component === null ? "" : ` · ${ledgerComponentLabel[entry.component]}`}
                    {entry.justification === null ? "" : ` · ${entry.justification}`}
                  </p>
                </div>
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    entry.amountCents < 0 ? "text-destructive" : "text-foreground",
                  )}
                >
                  {entry.amountCents > 0 ? "+" : ""}
                  {formatMoney(entry.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
