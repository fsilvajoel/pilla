import type { LoanCancelBlock } from "../domain/loan-cancellation";

/** Texto pt-BR de cada bloqueio do cancelamento de contrato (ADR-0025), devolvido no `detail` e à tela. */
export const CANCEL_BLOCK_DETAIL: Readonly<Record<LoanCancelBlock, string>> = {
  ALREADY_CANCELLED: "Este contrato já foi cancelado.",
  NOT_CANCELLABLE:
    "Só contrato ativo ou quitado pode ser cancelado aqui. Rascunho tem o próprio cancelar; contrato baixado, renovado ou renegociado não é cancelado.",
  FROM_ROLLOVER: "Contrato que veio de renovação ou renegociação não pode ser cancelado.",
  HAS_SUCCESSOR: "Este contrato deu origem a uma renovação ou renegociação e não pode ser cancelado.",
};
