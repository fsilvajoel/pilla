import type { ReactElement } from "react";
import { Card, CardContent } from "@/components/ui/card";
import type { PortalLoanDetailResponse } from "@/lib/api/portal";
import { formatDate, formatReais } from "@/lib/portal-format";

type OpenEnded = NonNullable<PortalLoanDetailResponse["openEnded"]>;

/** Juros mensais no portal (RF-80, RF-81): o que vem de juros e o que abate a dívida; sem código técnico da base. */
export function PortalOpenEnded({ openEnded }: { readonly openEnded: OpenEnded }): ReactElement {
  const base = openEnded.interestBase === "BASE_DEBT" ? "sobre a dívida base" : "sobre o saldo atual";
  return (
    <Card>
      <CardContent className="space-y-4">
        <h2 className="text-xl font-semibold">Juros mensais</h2>
        <p className="text-base">
          Parcela fixa de {formatReais(openEnded.fixedInstallmentCents)}, com juros {base}. O que passa dos juros abate
          a dívida.
        </p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">Dívida ainda sem parcela</dt>
            <dd className="font-semibold tabular-nums">{formatReais(openEnded.unscheduledPrincipalCents)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Próxima parcela: juros e abatimento</dt>
            <dd className="font-semibold tabular-nums">
              {formatReais(openEnded.nextInterestCents)} e {formatReais(openEnded.nextAmortizationCents)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Previsão de término</dt>
            <dd className="font-semibold tabular-nums">
              {openEnded.projectedPayoffDate === null ? "Sem data" : formatDate(openEnded.projectedPayoffDate)}
            </dd>
          </div>
        </dl>
        {openEnded.prepayments.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-base font-semibold">Reforços pagos</h3>
            <ul className="space-y-1 text-base">
              {openEnded.prepayments.map((item) => (
                <li key={`${item.paidAt}-${String(item.amountCents)}`} className="tabular-nums">
                  {formatDate(item.paidAt)}: {formatReais(item.amountCents)} (juros de{" "}
                  {formatReais(item.interestBeforeCents)} para {formatReais(item.interestAfterCents)})
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
