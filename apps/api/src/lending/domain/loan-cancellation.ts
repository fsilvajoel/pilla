// Quando um contrato pode ser cancelado por cadastro errado (ADR-0025). Cancelar não é baixar como perda (RN-C19).

/** Glossário: motivo do bloqueio do cancelamento (`LoanCancelBlock`); a mesma lista de `loanCancelBlockSchema`. */
export type LoanCancelBlock = "ALREADY_CANCELLED" | "NOT_CANCELLABLE" | "FROM_ROLLOVER" | "HAS_SUCCESSOR";

/** O que decide o cancelamento: o contrato e a contagem de sucessores, lidos com ele travado. */
export type CancelFacts = {
  readonly status: string;
  readonly originLoanId: string | null;
  readonly successorCount: number;
};

/**
 * Primeiro motivo que impede o cancelamento, ou null quando pode cancelar. Só ACTIVE e PAID_OFF (rascunho tem o
 * próprio cancelar; baixado, renovado e renegociado têm outro desfecho). Contrato ligado a renovação ou renegociação,
 * como origem ou como sucessor, fica de fora: cancelar deixaria o outro sem par.
 */
export function cancelBlockOf(facts: CancelFacts): LoanCancelBlock | null {
  if (facts.status === "CANCELLED") return "ALREADY_CANCELLED";
  if (facts.status !== "ACTIVE" && facts.status !== "PAID_OFF") return "NOT_CANCELLABLE";
  if (facts.originLoanId !== null) return "FROM_ROLLOVER";
  if (facts.successorCount > 0) return "HAS_SUCCESSOR";
  return null;
}
