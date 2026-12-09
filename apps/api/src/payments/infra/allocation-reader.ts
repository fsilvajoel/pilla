import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { paymentAllocations, payments } from "./schema";

/**
 * Pagamento confirmado e não estornado de uma parcela: data e os três componentes quitados. Para os encargos
 * (E11 D11) o desconto do mesmo pagamento soma-se ao dinheiro: o que foi abatido deixa de ser devido na mesma data
 * (RFC-007 §3.3).
 */
export type ConfirmedPayment = {
  readonly paidAt: string;
  readonly lateChargesCents: number;
  readonly interestCents: number;
  readonly principalCents: number;
};

export type ConfirmedAllocation = {
  readonly installmentId: string;
  /** Só dinheiro (linhas `PAYMENT`). */
  readonly principalCents: number;
  readonly interestCents: number;
  readonly lateChargesCents: number;
  /** Desconto da quitação (linhas `DISCOUNT`, ADR-0024): abate juros e encargos, nunca o principal. */
  readonly discountInterestCents: number;
  readonly discountLateChargesCents: number;
  /** Pagamentos da parcela em ordem de `paidAt` (histórico para os encargos, E11 D11). */
  readonly payments: readonly ConfirmedPayment[];
};

type Settled = { paidAt: string; lateChargesCents: number; interestCents: number; principalCents: number };
type InstallmentTotals = {
  principalCents: number;
  interestCents: number;
  lateChargesCents: number;
  discountInterestCents: number;
  discountLateChargesCents: number;
  history: Map<string, Settled>;
};

/** Por contrato e parcela, as alocações não estornadas de pagamentos CONFIRMED: soma e histórico por `paidAt`. */
export async function readConfirmedAllocationsForLoans(
  db: PgDatabase<PgQueryResultHKT>,
  loanIds: readonly string[],
): Promise<Map<string, ConfirmedAllocation[]>> {
  const result = new Map<string, ConfirmedAllocation[]>();
  if (loanIds.length === 0) return result;
  const rows = await db
    .select({
      loanId: paymentAllocations.loanId,
      installmentId: paymentAllocations.installmentId,
      paymentId: payments.id,
      paidAt: payments.paidAt,
      kind: paymentAllocations.kind,
      principalCents: sql<string>`sum(${paymentAllocations.principalCents})`,
      interestCents: sql<string>`sum(${paymentAllocations.interestCents})`,
      lateChargesCents: sql<string>`sum(${paymentAllocations.lateChargesCents})`,
    })
    .from(paymentAllocations)
    .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
    .where(
      and(
        inArray(paymentAllocations.loanId, [...loanIds]),
        isNotNull(paymentAllocations.installmentId),
        isNull(paymentAllocations.reversedAt),
        eq(payments.status, "CONFIRMED"),
        isNull(payments.reversedAt),
      ),
    )
    .groupBy(
      paymentAllocations.loanId,
      paymentAllocations.installmentId,
      payments.id,
      payments.paidAt,
      paymentAllocations.kind,
    )
    .orderBy(payments.paidAt, payments.id);
  const byLoan = new Map<string, Map<string, InstallmentTotals>>();
  for (const row of rows) {
    // O filtro da consulta já tira as alocações sem parcela (reforço); o tipo ainda é anulável.
    if (row.installmentId === null) continue;
    const byInstallment = byLoan.get(row.loanId) ?? new Map<string, InstallmentTotals>();
    const totals = byInstallment.get(row.installmentId) ?? {
      principalCents: 0,
      interestCents: 0,
      lateChargesCents: 0,
      discountInterestCents: 0,
      discountLateChargesCents: 0,
      history: new Map<string, Settled>(),
    };
    const principal = Number(row.principalCents);
    const interest = Number(row.interestCents);
    const lateCharges = Number(row.lateChargesCents);
    if (row.kind === "DISCOUNT") {
      totals.discountInterestCents += interest;
      totals.discountLateChargesCents += lateCharges;
    } else {
      totals.principalCents += principal;
      totals.interestCents += interest;
      totals.lateChargesCents += lateCharges;
    }
    const settled = totals.history.get(row.paymentId) ?? {
      paidAt: row.paidAt,
      principalCents: 0,
      interestCents: 0,
      lateChargesCents: 0,
    };
    settled.principalCents += principal;
    settled.interestCents += interest;
    settled.lateChargesCents += lateCharges;
    totals.history.set(row.paymentId, settled);
    byInstallment.set(row.installmentId, totals);
    byLoan.set(row.loanId, byInstallment);
  }
  for (const [loanId, byInstallment] of byLoan) {
    result.set(
      loanId,
      [...byInstallment].map(([installmentId, { history, ...sums }]) => ({
        installmentId,
        ...sums,
        payments: [...history.values()],
      })),
    );
  }
  return result;
}

/** Por parcela, as alocações não estornadas de pagamentos CONFIRMED do contrato: soma e histórico por `paidAt`. */
export async function readConfirmedAllocations(
  db: PgDatabase<PgQueryResultHKT>,
  loanId: string,
): Promise<ConfirmedAllocation[]> {
  return (await readConfirmedAllocationsForLoans(db, [loanId])).get(loanId) ?? [];
}

/** Reforço confirmado e não estornado: principal abatido sem parcela (RFC-006 §3.6) e o instante da confirmação. */
export type ConfirmedPrepayment = {
  readonly paymentId: string;
  /** Valor do pagamento todo (parcelas vencidas + abate do não parcelado). */
  readonly amountCents: number;
  readonly principalCents: number;
  readonly paidAt: string;
  readonly confirmedAt: Date;
};

/** Por contrato, os reforços confirmados e não estornados, do mais antigo para o mais novo (`confirmed_at`). */
export async function readConfirmedPrepaymentsForLoans(
  db: PgDatabase<PgQueryResultHKT>,
  loanIds: readonly string[],
): Promise<Map<string, ConfirmedPrepayment[]>> {
  const result = new Map<string, ConfirmedPrepayment[]>();
  if (loanIds.length === 0) return result;
  const rows = await db
    .select({
      loanId: paymentAllocations.loanId,
      paymentId: payments.id,
      amountCents: payments.amountCents,
      principalCents: paymentAllocations.principalCents,
      paidAt: payments.paidAt,
      confirmedAt: payments.confirmedAt,
    })
    .from(paymentAllocations)
    .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
    .where(
      and(
        inArray(paymentAllocations.loanId, [...loanIds]),
        isNull(paymentAllocations.installmentId),
        isNull(paymentAllocations.reversedAt),
        eq(payments.status, "CONFIRMED"),
        isNull(payments.reversedAt),
      ),
    )
    .orderBy(payments.confirmedAt, payments.id);
  for (const row of rows) {
    // CONFIRMED sempre tem confirmed_at; o tipo da coluna é anulável.
    if (row.confirmedAt === null) continue;
    const { loanId, ...prepayment } = row;
    result.set(loanId, [...(result.get(loanId) ?? []), { ...prepayment, confirmedAt: row.confirmedAt }]);
  }
  return result;
}
