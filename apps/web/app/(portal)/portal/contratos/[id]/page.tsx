import { ArrowLeftIcon } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactElement } from "react";
import { PortalInstallments } from "@/components/portal/portal-installments";
import { PortalPayments } from "@/components/portal/portal-payments";
import { PortalPix } from "@/components/portal/portal-pix";
import { PortalReminders } from "@/components/portal/portal-reminders";
import { PortalSituationBadge } from "@/components/portal/portal-situation-badge";
import { PortalSummary } from "@/components/portal/portal-summary";
import {
  getPortalLoan,
  getPortalPixOptions,
  PORTAL_COOKIE,
  PORTAL_EXPIRED_PATH,
  type PortalLoanDetailResponse,
  type PortalPixOptionsResponse,
} from "@/lib/api/portal";
import { ApiProblem } from "@/lib/api/problem";
import { googleCalendarUrl, upcomingReminders } from "@/lib/payment-reminders";
import { formatDate, formatReais } from "@/lib/portal-format";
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
  try {
    pix = await getPortalPixOptions(store.get(PORTAL_COOKIE)?.value, id);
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
  return (
    <div className="space-y-6">
      <Link href="/portal/contratos" className="inline-flex items-center gap-2 text-base underline underline-offset-4">
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        {t.back}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{portalTexts.list.contract(loan.loanNumber)}</h1>
        <PortalSituationBadge situation={loan.situation} />
      </div>
      <PortalSummary loan={loan} />
      {loan.situation === "PAID_OFF" ? (
        <p className="text-lg font-medium">{t.paidOff}</p>
      ) : (
        loan.nextInstallment !== null && (
          <p className="text-lg font-medium">
            {t.nextInstallment(formatReais(loan.nextInstallment.amountCents), formatDate(loan.nextInstallment.dueDate))}
          </p>
        )
      )}
      {loan.situation !== "PAID_OFF" && loan.lateChargesCents > 0 && (
        <p role="note" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-base">
          {t.lateCharges(formatReais(loan.lateChargesCents))}
        </p>
      )}
      {pix !== null && loan.situation !== "PAID_OFF" && <PortalPix loanId={id} pix={pix} />}
      {reminders.length > 0 && <PortalReminders loanId={id} reminders={reminders} />}
      <PortalInstallments installments={loan.installments} />
      <PortalPayments payments={loan.payments} />
    </div>
  );
}
