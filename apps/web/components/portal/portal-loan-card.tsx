import Link from "next/link";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { PortalLoanListResponse, PortalPixOptionsResponse } from "@/lib/api/portal";
import { formatDate, formatReais } from "@/lib/portal-format";
import { portalTexts } from "@/lib/portal-texts";
import { PortalPix } from "./portal-pix";
import { PortalSituationBadge } from "./portal-situation-badge";

type PortalLoanItem = PortalLoanListResponse["items"][number];

interface Props {
  loan: PortalLoanItem;
  /** `null` para contrato quitado ou quando a consulta do Pix falhou. */
  pix: PortalPixOptionsResponse | null;
}

export function PortalLoanCard({ loan, pix }: Props): ReactElement {
  const t = portalTexts.list;
  const overdue = loan.situation === "OVERDUE";
  const payable = loan.situation === "PAID_OFF" ? null : pix;
  const offersPix = payable !== null && (payable.pendingNotice || payable.options.length > 0);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-lg">{t.contract(loan.loanNumber)}</CardTitle>
        <PortalSituationBadge situation={loan.situation} />
      </CardHeader>
      <CardContent className="space-y-3 text-base">
        <div className="space-y-1">
          <p>{t.borrowed(formatReais(loan.principalCents))}</p>
          {loan.situation === "PAID_OFF" ? (
            <p>{t.paidOff}</p>
          ) : (
            <>
              <p>{t.outstanding(formatReais(loan.outstandingCents))}</p>
              {loan.nextDueDate !== null && (
                // Em atraso, a próxima parcela é a mais antiga em aberto, já vencida (RF-65).
                <p className={overdue ? "font-semibold text-destructive" : undefined}>
                  {(overdue ? t.overdueSince : t.nextDue)(formatDate(loan.nextDueDate))}
                </p>
              )}
            </>
          )}
        </div>
        {offersPix && <PortalPix loanId={loan.id} pix={payable} quick />}
      </CardContent>
      <CardFooter>
        <Button asChild variant={offersPix ? "outline" : "default"} className="h-12 w-full text-base sm:w-auto">
          <Link href={`/portal/contratos/${loan.id}`}>{t.details}</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
