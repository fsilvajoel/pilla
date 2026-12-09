import { notFound, redirect } from "next/navigation";
import type { ReactElement } from "react";
import { canAmend, canEdit } from "@/components/loans/loan-actions";
import { EditLoanForm } from "@/components/loans/edit-loan-form";
import { PageHeader } from "@/components/shared/page-header";
import { getLoan, getLoanAmendment, listAccounts } from "@/lib/api/loans";
import { listPeople } from "@/lib/api/people";
import { ApiProblem } from "@/lib/api/problem";
import { searchPeopleAction } from "../../../pessoas/actions";
import { amendLoanAction, updateLoanAction } from "../../actions";

export default async function EditarContratoPage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  const loan = await getLoan(id).catch((error: unknown) => {
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  });
  if (canEdit(loan.status)) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={`Editar contrato ${loan.loanNumber}`} description={loan.personName} />
        <EditLoanForm loan={loan} onUpdate={updateLoanAction} />
      </div>
    );
  }
  // Contrato ativo (ADR-0022): só sem pagamento; bloqueado volta ao detalhe, que mostra o motivo.
  if (!canAmend(loan.status)) redirect(`/emprestimos/${id}`);
  const amendment = await getLoanAmendment(id);
  if (!amendment.allowed) redirect(`/emprestimos/${id}`);
  const [{ items: accounts }, { items: people }] = await Promise.all([listAccounts(), listPeople({ limit: 100 })]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Editar contrato ativo ${loan.loanNumber}`} description={loan.personName} />
      <EditLoanForm
        loan={loan}
        onUpdate={amendLoanAction}
        amend={{
          accountId: amendment.accountId,
          accounts,
          people: people.filter((person) => person.active),
          onSearch: searchPeopleAction,
        }}
      />
    </div>
  );
}
