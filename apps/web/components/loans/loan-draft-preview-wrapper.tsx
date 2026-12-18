"use client";

import { useState, type ReactElement } from "react";
import type { LoanDetailResponse } from "@pilla/schemas";
import { LoanDraftActions, type LoanDraftActionsProps } from "./loan-draft-actions";
import { LoanDraftPreview } from "./loan-draft-preview";

export type LoanDraftPreviewWrapperProps = Omit<LoanDraftActionsProps, "disbursedAt" | "onDisbursedAtChange"> & {
  readonly loan: LoanDetailResponse;
  /** hoje em Brasília (E10 D11), padrão da data de desembolso */
  readonly today: string;
};

/** Guarda a data do desembolso e a reparte entre a prévia e as ações do rascunho (RFC-008 §3.2). */
export function LoanDraftPreviewWrapper(props: LoanDraftPreviewWrapperProps): ReactElement {
  const { loan, today, ...actions } = props;
  const [disbursedAt, setDisbursedAt] = useState(today);
  return (
    <div className="flex flex-col gap-6">
      <LoanDraftPreview loan={loan} disbursedAt={disbursedAt} />
      <LoanDraftActions {...actions} disbursedAt={disbursedAt} onDisbursedAtChange={setDisbursedAt} />
    </div>
  );
}
