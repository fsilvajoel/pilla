import type { PaymentStatus } from "@pilla/schemas";
import type { ReactElement } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { paymentStatusLabel } from "@/lib/labels";

export type PaymentFiltersProps = {
  readonly status?: PaymentStatus | undefined;
  readonly loanId?: string | undefined;
  readonly personName?: string | undefined;
};

/** Valor da opção "Todos" na URL: sem situação, a API lista todos os status. */
export const TODAS_SITUACOES = "todos";

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm";

/** Query de situação e nome para links que preservam os filtros atuais. */
function filtrosUrl(status: PaymentStatus | undefined, personName: string | undefined): string {
  const params = new URLSearchParams({ status: status ?? TODAS_SITUACOES });
  if (personName) params.set("personName", personName);
  return `/pagamentos?${params.toString()}`;
}

/** Filtros por situação e por nome do cliente: formulário GET, sem JavaScript no cliente. */
export function PaymentFilters({ status, loanId, personName }: PaymentFiltersProps): ReactElement {
  const statusParam = status ?? TODAS_SITUACOES;
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Situação
        <select name="status" defaultValue={statusParam} className={selectClass}>
          <option value={TODAS_SITUACOES}>Todos</option>
          {Object.entries(paymentStatusLabel).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Cliente (nome)
        <Input
          name="personName"
          defaultValue={personName ?? ""}
          placeholder="Todos os clientes"
          maxLength={100}
          className="w-80"
        />
      </label>
      {loanId !== undefined && <input type="hidden" name="loanId" defaultValue={loanId} />}
      <Button type="submit" variant="outline">
        Filtrar
      </Button>
      {loanId !== undefined && (
        <Button asChild variant="ghost">
          <Link href={filtrosUrl(status, personName)}>Todos os contratos</Link>
        </Button>
      )}
      {personName !== undefined && personName !== "" && (
        <Button asChild variant="ghost">
          <Link href={`/pagamentos?status=${statusParam}${loanId !== undefined ? `&loanId=${loanId}` : ""}`}>
            Limpar
          </Link>
        </Button>
      )}
    </form>
  );
}
