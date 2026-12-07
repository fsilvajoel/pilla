import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PortalInstallmentStatus, PortalLoanDetailResponse } from "@/lib/api/portal";
import { formatDate, formatReais } from "@/lib/portal-format";
import { portalTexts } from "@/lib/portal-texts";
import { cn } from "@/lib/utils";

type Installment = PortalLoanDetailResponse["installments"][number];

const variantByStatus = {
  PAID: "success",
  OPEN: "outline",
  PARTIAL: "warning",
  OVERDUE: "destructive",
  OVERDUE_PARTIAL: "destructive",
} as const satisfies Record<PortalInstallmentStatus, "success" | "outline" | "warning" | "destructive">;

function StatusBadge({ status }: { status: PortalInstallmentStatus }): ReactElement {
  return <Badge variant={variantByStatus[status]}>{portalTexts.detail.installmentStatus[status]}</Badge>;
}

/** Tabela a partir de sm; no celular (360 px) cada parcela vira um bloco empilhado. */
export function PortalInstallments({ installments }: { installments: readonly Installment[] }): ReactElement {
  const t = portalTexts.detail.installments;
  // Próxima em aberto: primeira parcela não paga, na ordem recebida.
  const nextNumber = installments.find((item) => item.status !== "PAID")?.number;
  return (
    <section aria-labelledby="portal-installments-title">
      <Card>
        <CardContent className="space-y-3">
          <h2 id="portal-installments-title" className="text-xl font-semibold">
            {t.title}
          </h2>
          <ul className="space-y-3 sm:hidden">
            {installments.map((item) => (
              <li
                key={item.number}
                className={cn("space-y-1 rounded-lg border p-4", item.number === nextNumber && "bg-accent/40")}
              >
                <p className="flex items-center justify-between gap-2 font-medium">
                  <span>
                    {t.number} {item.number}
                  </span>
                  <StatusBadge status={item.status} />
                </p>
                <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-base tabular-nums">
                  <dt className="text-muted-foreground">{t.dueDate}</dt>
                  <dd className="text-right">{formatDate(item.dueDate)}</dd>
                  <dt className="text-muted-foreground">{t.amount}</dt>
                  <dd className="text-right">{formatReais(item.amountCents)}</dd>
                  <dt className="text-muted-foreground">{t.paid}</dt>
                  <dd className="text-right">{formatReais(item.paidCents)}</dd>
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.number}</TableHead>
                  <TableHead>{t.dueDate}</TableHead>
                  <TableHead className="text-right">{t.amount}</TableHead>
                  <TableHead className="text-right">{t.paid}</TableHead>
                  <TableHead className="text-right">{t.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {installments.map((item) => (
                  <TableRow key={item.number} className={cn(item.number === nextNumber && "bg-accent/40")}>
                    <TableCell>{item.number}</TableCell>
                    <TableCell>{formatDate(item.dueDate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatReais(item.amountCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatReais(item.paidCents)}</TableCell>
                    <TableCell className="text-right">
                      <StatusBadge status={item.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
