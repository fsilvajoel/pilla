import type { LoanAmendBlock } from "../domain/loan-amendment";

/** Texto pt-BR de cada bloqueio da edição de contrato ativo (ADR-0022), devolvido no `detail` e à tela. */
export const AMEND_BLOCK_DETAIL: Readonly<Record<LoanAmendBlock, string>> = {
  NOT_ACTIVE:
    "Só contrato ativo pode ser editado aqui. Rascunho tem a própria edição; contrato quitado, cancelado, baixado, renovado ou renegociado não muda.",
  FROM_ROLLOVER: "Contrato que veio de renovação ou renegociação não pode ser editado.",
  HAS_SUCCESSOR: "Este contrato deu origem a uma renovação ou renegociação e não pode ser editado.",
  HAS_PAYMENTS:
    "Contrato com pagamento registrado (em conferência, confirmado, rejeitado ou estornado) não pode ser editado: as parcelas já têm histórico de recebimento. Use a renegociação.",
  HAS_PIX_CHARGES:
    "Contrato com cobrança Pix gerada no portal não pode ser editado: o cliente pode pagar pelo valor antigo. Use a renegociação.",
};
