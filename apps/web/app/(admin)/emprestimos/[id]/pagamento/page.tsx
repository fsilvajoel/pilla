import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { PaymentForm } from "@/components/payment-form";
import { getLoan, listAccounts } from "@/lib/api/loans";
import { previewAllocation } from "@/lib/api/payments";
import { ApiProblem } from "@/lib/api/problem";
import { todayInBrt } from "@/lib/today";
import { createPaymentAction, payoffQuoteAction, previewPaymentAction } from "../../../pagamentos/actions";

/** Contrato sucessor de um contrato fechado: vem no problema de uma prévia (RN-R09). */
async function findSuccessor(loanId: string, today: string): Promise<string | undefined> {
  try {
    await previewAllocation({ loanId, amountCents: 1, paidAt: today });
  } catch (error) {
    if (error instanceof ApiProblem && error.successorLoanId !== null) return error.successorLoanId;
  }
  return undefined;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function PaymentPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<{ desconto?: string; date?: string; reforco?: string; valor?: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  const { desconto, date, reforco, valor } = await searchParams;
  const now = todayInBrt(new Date());
  // fluxo da quitação: `?desconto=1&date=` abre o formulário com o desconto marcado na data cotada
  const today = date !== undefined && ISO_DATE.test(date) ? date : now;
  const loan = await getLoan(id).catch((error: unknown) => {
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  });
  const closed = loan.status === "RENEWED" || loan.status === "RENEGOTIATED";
  const [accounts, successorLoanId] = await Promise.all([
    listAccounts(),
    closed ? findSuccessor(loan.id, today) : Promise.resolve(undefined),
  ]);
  return (
    <PaymentForm
      loan={loan}
      accounts={accounts.items}
      today={today}
      initialDiscount={desconto === "1"}
      {...(reforco === "1" && loan.type === "INTEREST_ONLY"
        ? { initialPrepayment: { amountCents: /^\d{1,12}$/.test(valor ?? "") ? Number(valor) : 0 } }
        : {})}
      onQuote={payoffQuoteAction}
      {...(successorLoanId === undefined ? {} : { successorLoanId })}
      onPreview={previewPaymentAction}
      onSubmit={createPaymentAction}
    />
  );
}
