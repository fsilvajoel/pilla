import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { cents, formatReais, parseReais } from "@pilla/finance";
import { canRollover, formatDateBr } from "@/components/loans/loan-actions";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getLoan, getPrepaymentQuote } from "@/lib/api/loans";
import { ApiProblem } from "@/lib/api/problem";
import { todayInBrt } from "@/lib/today";

const money = (value: number): string => `R$ ${formatReais(cents(BigInt(value)))}`;

function amountOf(text: string | undefined): number | null {
  if (text === undefined || text.trim() === "") return null;
  try {
    const value = Number(parseReais(text));
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Reforço (RF-26): simula o antes e o depois por GET (`?valor=` em reais) e leva ao registro do pagamento. */
export default async function ReforcoPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<{ valor?: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  const { valor } = await searchParams;
  const loan = await getLoan(id).catch((error: unknown) => {
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  });
  if (!canRollover(loan.status) || loan.type !== "INTEREST_ONLY") notFound();
  const amount = amountOf(valor);
  const today = todayInBrt(new Date());
  const quote =
    amount === null
      ? null
      : await getPrepaymentQuote(id, amount, today).catch((error: unknown) => {
          if (error instanceof ApiProblem && error.status >= 400 && error.status < 500) return error;
          throw error;
        });
  const shortcuts =
    quote === null || quote instanceof ApiProblem
      ? []
      : [
          { label: "Metade", value: quote.shortcuts.halfCents },
          { label: "Quitar", value: quote.shortcuts.payoffCents },
          { label: "Acabar em 6 meses", value: quote.shortcuts.finishIn6Cents },
          { label: "Acabar em 12 meses", value: quote.shortcuts.finishIn12Cents },
        ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Reforço do contrato ${loan.loanNumber}`} description={loan.personName} />
      <form method="get" className="flex max-w-xl items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="valor">Valor do reforço (R$)</Label>
          <Input id="valor" name="valor" inputMode="decimal" defaultValue={valor ?? ""} />
        </div>
        <Button type="submit">Simular</Button>
      </form>
      {quote instanceof ApiProblem && (
        <p role="alert" className="text-sm text-destructive">
          {quote.message}
        </p>
      )}
      {quote !== null && !(quote instanceof ApiProblem) && (
        <section aria-label="Simulação do reforço" className="flex flex-col gap-3">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-muted-foreground">Vai para parcelas vencidas</dt>
              <dd className="font-medium">{money(quote.toInstallmentsCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Abate o principal</dt>
              <dd className="font-medium">{money(quote.prepaymentPrincipalCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Efeito nos juros a partir de</dt>
              <dd className="font-medium">
                {quote.effectiveFromDueDate === null ? "—" : formatDateBr(quote.effectiveFromDueDate)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Juros do mês: antes / depois</dt>
              <dd className="font-medium">
                {money(quote.before.nextInterestCents)} / {money(quote.after.nextInterestCents)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Fim previsto: antes / depois</dt>
              <dd className="font-medium">
                {quote.before.payoffDate === null ? "sem fim" : formatDateBr(quote.before.payoffDate)} /{" "}
                {quote.after.payoffDate === null ? "sem fim" : formatDateBr(quote.after.payoffDate)}
              </dd>
            </div>
          </dl>
          <div>
            <Button asChild>
              <Link href={`/emprestimos/${id}/pagamento?reforco=1&valor=${String(quote.amountCents)}`}>
                Registrar reforço de {money(quote.amountCents)}
              </Link>
            </Button>
          </div>
        </section>
      )}
      {shortcuts.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Atalhos">
          {shortcuts.map((item) => (
            <Button key={item.label} asChild variant="outline">
              <Link href={`/emprestimos/${id}/reforco?valor=${formatReais(cents(BigInt(item.value)))}`}>
                {item.label}: {money(item.value)}
              </Link>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
