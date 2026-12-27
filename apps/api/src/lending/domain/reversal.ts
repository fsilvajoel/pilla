// Efeito do estorno de um pagamento sobre o status do contrato (PRD-001 RN-R10 e RN-R11).
import type { LoanStatus } from "./loan-status";

/** RN-R11: true quando o estorno é bloqueado, porque o contrato é RENEWED ou RENEGOTIATED. */
export function isReversalBlocked(status: LoanStatus): boolean {
  return status === "RENEWED" || status === "RENEGOTIATED";
}

/**
 * RN-R10 (revisada em 27/12/2026): true quando o estorno reabre o contrato (volta para ACTIVE), isto é, o contrato
 * é PAID_OFF e depois do estorno ainda há algo em aberto: saldo total (`totalOutstandingCents` = principal + juros
 * + encargos devidos, centavos em bigint, ADR-0004) maior que zero, ou encargos que o pagamento estornado havia
 * quitado (`reversedLateChargesCents`) e que voltam a ser devidos. Assim contrato e parcela voltam ao estado de
 * antes do pagamento, como se ele nunca tivesse existido.
 */
export function reopensOnReversal(
  status: LoanStatus,
  totalOutstandingCents: bigint,
  reversedLateChargesCents: bigint,
): boolean {
  return status === "PAID_OFF" && (totalOutstandingCents > 0n || reversedLateChargesCents > 0n);
}
