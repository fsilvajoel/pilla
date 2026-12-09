// Quando um contrato ativo pode ser editado no próprio contrato (ADR-0021, Proposto; exceção à RN-C06).

/** Glossário: motivo do bloqueio da edição (`LoanAmendBlock`); a mesma lista de `loanAmendBlockSchema`. */
export type LoanAmendBlock = "NOT_ACTIVE" | "FROM_ROLLOVER" | "HAS_SUCCESSOR" | "HAS_PAYMENTS" | "HAS_PIX_CHARGES";

/** O que decide a edição: o contrato e as contagens lidas com ele travado. */
export type AmendFacts = {
  readonly status: string;
  readonly originLoanId: string | null;
  readonly successorCount: number;
  readonly paymentCount: number;
  readonly pixChargeCount: number;
};

/**
 * Primeiro motivo que impede a edição, ou null quando pode editar. Pagamento em qualquer status (inclusive rejeitado
 * ou estornado) e cobrança Pix gerada bloqueiam: é a leitura mais restritiva do pedido do dono (ADR-0021).
 */
export function amendBlockOf(facts: AmendFacts): LoanAmendBlock | null {
  if (facts.status !== "ACTIVE") return "NOT_ACTIVE";
  if (facts.originLoanId !== null) return "FROM_ROLLOVER";
  if (facts.successorCount > 0) return "HAS_SUCCESSOR";
  if (facts.paymentCount > 0) return "HAS_PAYMENTS";
  if (facts.pixChargeCount > 0) return "HAS_PIX_CHARGES";
  return null;
}
