import { FileTextIcon } from "lucide-react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactElement } from "react";
import { PortalLoanCard } from "@/components/portal/portal-loan-card";
import { PortalPixBlocked } from "@/components/portal/portal-pix-blocked";
import { EmptyState } from "@/components/shared/empty-state";
import {
  getPortalLoans,
  getPortalPixOptions,
  PORTAL_COOKIE,
  PORTAL_EXPIRED_PATH,
  type PortalLoanListResponse,
} from "@/lib/api/portal";
import { ApiProblem } from "@/lib/api/problem";
import { isPixBlocked } from "@/lib/portal-overdue";
import { portalTexts } from "@/lib/portal-texts";
import { todayInBrt } from "@/lib/today";

export const dynamic = "force-dynamic";

export default async function PortalLoansPage(): Promise<ReactElement> {
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  let list: PortalLoanListResponse;
  try {
    list = await getPortalLoans(token);
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 401) redirect(PORTAL_EXPIRED_PATH);
    throw error;
  }
  // Falha no Pix de um contrato não derruba a lista: o cartão só fica sem o Pix (RF-65).
  const items = await Promise.all(
    list.items.map(async (loan) => ({
      loan,
      pix: loan.situation === "PAID_OFF" ? null : await getPortalPixOptions(token, loan.id).catch(() => null),
    })),
  );
  const pixBlocked = isPixBlocked(list.items, todayInBrt(new Date()));
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{portalTexts.list.title}</h1>
      {pixBlocked && <PortalPixBlocked />}
      {items.length === 0 ? (
        <EmptyState text={portalTexts.list.empty} icon={FileTextIcon} />
      ) : (
        <ul className="space-y-4">
          {items.map(({ loan, pix }) => (
            <li key={loan.id}>
              <PortalLoanCard loan={loan} pix={pix} pixBlocked={pixBlocked} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
