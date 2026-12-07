import { ArrowRightIcon, BanknoteIcon, CalendarIcon } from "lucide-react";
import Link from "next/link";
import type { ComponentType, ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import type { PortalLoanListResponse, PortalPixOptionsResponse } from "@/lib/api/portal";
import { formatDate, formatReais } from "@/lib/portal-format";
import { portalTexts } from "@/lib/portal-texts";
import { cn } from "@/lib/utils";
import { PortalBalancePanel } from "./portal-balance-panel";
import { PortalPix } from "./portal-pix";

type PortalLoanItem = PortalLoanListResponse["items"][number];

interface Props {
  loan: PortalLoanItem;
  /** `null` para contrato quitado ou quando a consulta do Pix falhou. */
  pix: PortalPixOptionsResponse | null;
  /** Atraso em algum contrato do cliente: nenhum gera Pix. */
  pixBlocked: boolean;
}

interface FactProps {
  icon: ComponentType<{ className?: string; "aria-hidden"?: "true" }>;
  label: string;
  value: string;
  valueClassName?: string;
}

/** Par rótulo/valor da grade de dados do contrato, com ícone em destaque. */
function Fact({ icon: Icon, label, value, valueClassName }: FactProps): ReactElement {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className={cn("text-base font-semibold tabular-nums", valueClassName)}>{value}</dd>
      </div>
    </div>
  );
}

export function PortalLoanCard({ loan, pix, pixBlocked }: Props): ReactElement {
  const t = portalTexts.list;
  const overdue = loan.situation === "OVERDUE";
  const paidOff = loan.situation === "PAID_OFF";
  const payable = paidOff ? null : pix;
  const offersPix = payable !== null && (payable.pendingNotice || payable.options.length > 0);
  const hasPixToPay = !pixBlocked && payable !== null && !payable.pendingNotice && payable.options.length > 0;
  return (
    <Card className="gap-0 py-0">
      <PortalBalancePanel
        heading="h2"
        className="rounded-none"
        loanNumber={loan.loanNumber}
        situation={loan.situation}
        outstandingCents={loan.outstandingCents}
      />
      <CardContent className="space-y-4 py-(--card-spacing)">
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-4">
          {!paidOff && loan.nextDueDate !== null && (
            // Em atraso, a próxima parcela é a mais antiga em aberto, já vencida (RF-65).
            <Fact
              icon={CalendarIcon}
              label={overdue ? t.overdueLabel : t.nextDueLabel}
              value={formatDate(loan.nextDueDate)}
              {...(overdue && { valueClassName: "text-destructive" })}
            />
          )}
          <Fact icon={BanknoteIcon} label={t.borrowedLabel} value={formatReais(loan.principalCents)} />
        </dl>
        {paidOff && <p className="text-base">{t.paidOff}</p>}
        {offersPix && <PortalPix loanId={loan.id} pix={payable} blocked={pixBlocked} quick />}
      </CardContent>
      <CardFooter className="sm:justify-end">
        <Button asChild variant={hasPixToPay ? "outline" : "default"} className="h-12 w-full text-base sm:w-auto">
          <Link href={`/portal/contratos/${loan.id}`}>
            {t.details}
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
