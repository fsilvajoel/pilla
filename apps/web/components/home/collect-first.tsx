import type { OverdueInstallmentItem } from "@pilla/schemas";
import Link from "next/link";
import type { ReactElement } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/components/treasury/treasury-format";

const TOP = 5;

/** Maior atraso primeiro; em empate, o maior valor a pagar. */
export function topOverdue(items: readonly OverdueInstallmentItem[]): readonly OverdueInstallmentItem[] {
  return [...items].sort((a, b) => b.daysOverdue - a.daysOverdue || b.totalDueCents - a.totalDueCents).slice(0, TOP);
}

/** "Cobrar primeiro": as 5 parcelas mais atrasadas (RF-50); "Receber" abre o pagamento do contrato. */
export function CollectFirst({ items }: { readonly items: readonly OverdueInstallmentItem[] }): ReactElement {
  const rows = topOverdue(items);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Cobrar primeiro: atrasadas</CardTitle>
        <CardAction>
          <Link
            href="/alertas#alertas-atrasadas"
            className="text-sm font-medium text-primary-foreground hover:underline"
          >
            Ver todas em Alertas →
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyState text="Nenhuma parcela atrasada." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pessoa</TableHead>
                <TableHead className="hidden sm:table-cell">Contrato</TableHead>
                <TableHead className="hidden sm:table-cell">Parcela</TableHead>
                <TableHead className="hidden sm:table-cell">Atraso</TableHead>
                <TableHead className="hidden text-right md:table-cell">Encargos</TableHead>
                <TableHead className="text-right">Total a pagar</TableHead>
                <TableHead>
                  <span className="sr-only">Ação</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.loanId}-${String(row.installmentNumber)}`}>
                  <TableCell className="whitespace-normal">
                    <span className="block font-medium">{row.personName}</span>
                    <Link
                      href={`/emprestimos/${row.loanId}`}
                      className="text-xs font-medium text-primary-foreground hover:underline sm:hidden"
                    >
                      {row.loanNumber} · parcela {String(row.installmentNumber)}
                    </Link>
                    <Badge variant="destructive" className="mt-1 sm:hidden">
                      {String(row.daysOverdue)} {row.daysOverdue === 1 ? "dia" : "dias"}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Link
                      href={`/emprestimos/${row.loanId}`}
                      className="font-medium text-primary-foreground hover:underline"
                    >
                      {row.loanNumber}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{String(row.installmentNumber)}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge variant="destructive">
                      {String(row.daysOverdue)} {row.daysOverdue === 1 ? "dia" : "dias"}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {formatMoney(row.lateChargesCents)}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {formatMoney(row.totalDueCents)}
                  </TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/emprestimos/${row.loanId}/pagamento`}>Receber</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
