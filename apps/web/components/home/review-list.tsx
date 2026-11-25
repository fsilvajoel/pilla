import type { PendingReviewItem } from "@pilla/schemas";
import { FileText } from "lucide-react";
import Link from "next/link";
import type { ReactElement } from "react";
import { formatDateBr } from "@/components/loans/loan-actions";
import { formatMoney } from "@/components/treasury/treasury-format";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { paymentMethodLabel } from "@/lib/labels";

const SHOWN = 4;

/** "Pagamentos a conferir" (RF-50); "Conferir" abre a fila de pagamentos filtrada pelo contrato. */
export function ReviewList({ items }: { readonly items: readonly PendingReviewItem[] }): ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Pagamentos a conferir</CardTitle>
        <CardAction>
          <Link
            href="/pagamentos?status=PENDING_REVIEW"
            className="text-sm font-medium text-primary-foreground hover:underline"
          >
            Pagamentos →
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum pagamento aguardando conferência.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {items.slice(0, SHOWN).map((item) => (
              <li key={item.paymentId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning text-warning-foreground"
                >
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.personName}</p>
                  <p className="text-xs text-muted-foreground">
                    {paymentMethodLabel[item.method]} · {item.loanNumber} · pago em {formatDateBr(item.paidAt)}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{formatMoney(item.amountCents)}</span>
                <Button size="sm" asChild>
                  <Link href={`/pagamentos?status=PENDING_REVIEW&loanId=${item.loanId}`}>Conferir</Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
