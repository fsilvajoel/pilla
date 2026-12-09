import {
  paymentChannelSchema,
  paymentKindSchema,
  paymentMethodSchema,
  paymentStatusSchema,
  type PaymentAllocation,
  type PaymentListItem,
  type PaymentResponse,
  pixTxidSchema,
} from "@pilla/schemas";
import { ProblemException } from "../../core/http/problem-exception";
import type { PaymentLoan } from "../../lending/public/loan-for-payment";
import type { PaymentRow } from "../infra/schema";

/** Valor de um mapa de apoio (nome da pessoa, número do contrato); falta é dado inconsistente entre módulos. */
export function lookedUp(values: ReadonlyMap<string, string>, id: string, what: string): string {
  const value = values.get(id);
  if (value === undefined) throw new ProblemException("INTERNAL_ERROR", `${what} do pagamento não encontrado.`);
  return value;
}

const instantOf = (date: Date | null): string | null => (date === null ? null : date.toISOString());

/** Linha da lista (RFC-004 §3). */
export function toListItem(
  row: PaymentRow,
  loanNumbers: ReadonlyMap<string, string>,
  personNames: ReadonlyMap<string, string>,
  txids: ReadonlyMap<string, string>,
): PaymentListItem {
  const txid = txids.get(row.id);
  return {
    id: row.id,
    loanId: row.loanId,
    loanNumber: lookedUp(loanNumbers, row.loanId, "Número do contrato"),
    personId: row.personId,
    personName: lookedUp(personNames, row.personId, "Pessoa"),
    accountId: row.accountId,
    paidAt: row.paidAt,
    amountCents: row.amountCents,
    method: paymentMethodSchema.parse(row.method),
    kind: paymentKindSchema.parse(row.kind),
    status: paymentStatusSchema.parse(row.status),
    channel: paymentChannelSchema.parse(row.channel),
    txid: txid === undefined ? null : pixTxidSchema.parse(txid),
    isRecovery: row.isRecovery,
    discountCents: row.discountCents,
    discountReason: row.discountReason,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    confirmedAt: instantOf(row.confirmedAt),
    reversedAt: instantOf(row.reversedAt),
  };
}

/** Resposta de POST /payments (sem alocação) e de POST /payments/{id}/confirm (com a alocação gravada). */
export function toPaymentResponse(
  row: PaymentRow,
  loan: PaymentLoan,
  personNames: ReadonlyMap<string, string>,
  txids: ReadonlyMap<string, string>,
  allocations: readonly PaymentAllocation[],
  prepaymentPrincipalCents = 0,
): PaymentResponse {
  const item = toListItem(row, new Map([[loan.id, loan.loanNumber]]), personNames, txids);
  return {
    ...item,
    reversalReason: row.reversalReason,
    loanStatus: loan.status,
    allocations: [...allocations],
    prepaymentPrincipalCents,
  };
}
