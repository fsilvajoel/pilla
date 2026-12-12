import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  readConfirmedAllocations,
  readConfirmedAllocationsForLoans,
  readConfirmedPrepaymentsForLoans,
  type ConfirmedPrepayment,
  type ConfirmedAllocation,
  type ConfirmedPayment,
} from "../infra/allocation-reader";

export type { ConfirmedAllocation, ConfirmedPayment, ConfirmedPrepayment };

/** Alocações confirmadas e não estornadas do contrato, somadas por parcela e por componente. */
export function confirmedAllocationsByLoan(
  db: PgDatabase<PgQueryResultHKT>,
  loanId: string,
): Promise<ConfirmedAllocation[]> {
  return readConfirmedAllocations(db, loanId);
}

/** Mesma leitura para vários contratos numa consulta só; contrato sem alocação confirmada fica fora do mapa. */
export function confirmedAllocationsByLoans(
  db: PgDatabase<PgQueryResultHKT>,
  loanIds: readonly string[],
): Promise<Map<string, ConfirmedAllocation[]>> {
  return readConfirmedAllocationsForLoans(db, loanIds);
}

/** Reforços confirmados e não estornados (alocação sem parcela) de vários contratos, numa consulta só. */
export function confirmedPrepaymentsByLoans(
  db: PgDatabase<PgQueryResultHKT>,
  loanIds: readonly string[],
): Promise<Map<string, ConfirmedPrepayment[]>> {
  return readConfirmedPrepaymentsForLoans(db, loanIds);
}

/** Reforços confirmados e não estornados do contrato, do mais antigo para o mais novo. */
export async function confirmedPrepaymentsByLoan(
  db: PgDatabase<PgQueryResultHKT>,
  loanId: string,
): Promise<ConfirmedPrepayment[]> {
  return (await readConfirmedPrepaymentsForLoans(db, [loanId])).get(loanId) ?? [];
}
