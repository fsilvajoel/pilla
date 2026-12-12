import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { CancelContractForm } from "@/components/loans/cancel-contract-form";
import { canCancelContract } from "@/components/loans/loan-actions";
import { PageHeader } from "@/components/shared/page-header";
import { getLoan, getLoanCancellation } from "@/lib/api/loans";
import { ApiProblem } from "@/lib/api/problem";
import { cancelLoanContractAction } from "../../actions";

export default async function CancelarContratoPage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  const loan = await getLoan(id).catch((error: unknown) => {
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  });
  if (!canCancelContract(loan.status)) notFound();
  const preview = await getLoanCancellation(loan.id);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Cancelar contrato ${loan.loanNumber}`} description={loan.personName} />
      <CancelContractForm
        loanId={loan.id}
        version={loan.version}
        preview={preview}
        onCancel={cancelLoanContractAction}
      />
    </div>
  );
}
