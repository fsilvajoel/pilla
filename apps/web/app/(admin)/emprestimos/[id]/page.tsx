import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { LoanDetailView } from "@/components/loans/loan-detail-view";
import { LoanDraftPreviewWrapper } from "@/components/loans/loan-draft-preview-wrapper";
import { canActivate, canAmend, canCancel } from "@/components/loans/loan-actions";
import { getLoan, getLoanAmendment, listAccounts } from "@/lib/api/loans";
import { ApiProblem } from "@/lib/api/problem";
import { todayInBrt } from "@/lib/today";
import { activateLoanAction, cancelLoanAction } from "../actions";

export default async function ContratoPage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  const loan = await getLoan(id).catch((error: unknown) => {
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  });
  const draft = canActivate(loan.status) || canCancel(loan.status);
  const accounts = draft ? (await listAccounts()).items : [];
  // Contrato ativo: a API diz se dá para editar (sem pagamento) e o motivo quando não dá (ADR-0022).
  const amendment = canAmend(loan.status) ? await getLoanAmendment(loan.id) : null;
  return (
    <LoanDetailView loan={loan} amendment={amendment}>
      {draft && loan.status === "DRAFT" && (
        <LoanDraftPreviewWrapper
          loan={loan}
          loanId={loan.id}
          version={loan.version}
          principalCents={loan.principalCents}
          today={todayInBrt(new Date())}
          accounts={accounts}
          inheritsAccount={loan.originLoanId !== null}
          onActivate={activateLoanAction}
          onCancel={cancelLoanAction}
        />
      )}
    </LoanDetailView>
  );
}
