import { ArrowLeftIcon, CalendarIcon } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { PortalOpenEnded } from "@/components/portal/portal-open-ended";
import { PortalInstallments } from "@/components/portal/portal-installments";
import { PortalPayments } from "@/components/portal/portal-payments";
import { PortalPix } from "@/components/portal/portal-pix";
import { PortalBalancePanel } from "@/components/portal/portal-balance-panel";
import { PortalReminders } from "@/components/portal/portal-reminders";
import {
  getPortalLoan,
  getPortalLoans,
  getPortalPixOptions,
  PORTAL_COOKIE,
  PORTAL_EXPIRED_PATH,
  type PortalLoanDetailResponse,
  type PortalPixOptionsResponse,
} from "@/lib/api/portal";
import { ApiProblem } from "@/lib/api/problem";
import { googleCalendarUrl, upcomingReminders } from "@/lib/payment-reminders";
import { formatDate, formatReais } from "@/lib/portal-format";
import { isPixBlocked } from "@/lib/portal-overdue";
import { portalTexts } from "@/lib/portal-texts";
import { todayInBrt } from "@/lib/today";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function PortalLoanPage({ params }: PageProps): Promise<ReactElement> {
  const { id } = await params;
  const store = await cookies();
  let loan: PortalLoanDetailResponse;
  try {
    loan = await getPortalLoan(store.get(PORTAL_COOKIE)?.value, id);
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 401) redirect(PORTAL_EXPIRED_PATH);
    // 404 igual para contrato inexistente e de outro cliente (D10).
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  }

  // Falha no Pix não derruba a página: o bloco só deixa de aparecer (E18-F04).
  let pix: PortalPixOptionsResponse | null = null;
  let pixBlocked = false;
  try {
    const token = store.get(PORTAL_COOKIE)?.value;
    // O atraso de qualquer contrato bloqueia este também, por isso a lista inteira.
    const [options, list] = await Promise.all([getPortalPixOptions(token, id), getPortalLoans(token)]);
    pix = options;
    pixBlocked = isPixBlocked(list.items, todayInBrt(new Date()));
  } catch {
    pix = null;
  }

  // Lembretes de agenda: só parcelas futuras (RF-68, ADR-0019, E19 D3).
  const reminders = upcomingReminders(loan, todayInBrt(new Date())).map((item) => ({
    number: item.number,
    total: item.total,
    dueDate: item.dueDate,
    googleUrl: googleCalendarUrl(item),
  }));

  const t = portalTexts.detail;
  const summaryRows: readonly (readonly [string, number])[] = [
    [t.summary.principal, loan.principalCents],
    [t.summary.total, loan.totalCents],
    [t.summary.paid, loan.paidCents],
  ];
  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" className="h-11 min-h-11 whitespace-normal text-base">
        <Link href="/portal/contratos">
          <ArrowLeftIcon aria-hidden="true" />
          {t.back}
        </Link>
      </Button>
      <PortalBalancePanel
        heading="h1"
        loanNumber={loan.loanNumber}
        situation={loan.situation}
        outstandingCents={loan.outstandingCents}
        progress={{ paidCents: loan.paidCents, totalCents: loan.totalCents }}
        discountCents={loan.discountCents}
      >
        <Separator className="bg-accent/20" />
        <dl className="grid gap-3 sm:grid-cols-3">
          {summaryRows.map(([label, cents]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 sm:block">
              <dt className="text-sm text-accent">{label}</dt>
              <dd className="font-semibold tabular-nums">{formatReais(cents)}</dd>
            </div>
          ))}
        </dl>
      </PortalBalancePanel>
      {loan.situation === "PAID_OFF" ? (
        <p className="text-lg font-medium">{t.paidOff}</p>
      ) : (
        loan.nextInstallment !== null && (
          <Card>
            <CardContent className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <CalendarIcon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-muted-foreground">{t.nextInstallmentLabel}</p>
                <p className="text-base font-medium tabular-nums">{formatDate(loan.nextInstallment.dueDate)}</p>
              </div>
              <p className="shrink-0 text-xl font-semibold tabular-nums">
                {formatReais(loan.nextInstallment.amountCents)}
              </p>
            </CardContent>
          </Card>
        )
      )}
      {loan.openEnded !== null && loan.situation !== "PAID_OFF" && <PortalOpenEnded openEnded={loan.openEnded} />}
      {loan.situation !== "PAID_OFF" && loan.lateChargesCents > 0 && (
        <p role="note" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-base">
          {t.lateCharges(formatReais(loan.lateChargesCents))}
        </p>
      )}
      {pix !== null && loan.situation !== "PAID_OFF" && <PortalPix loanId={id} pix={pix} blocked={pixBlocked} />}
      {reminders.length > 0 && <PortalReminders loanId={id} reminders={reminders} />}
      <PortalInstallments installments={loan.installments} />
      <PortalPayments payments={loan.payments} />
    </div>
  );
}
