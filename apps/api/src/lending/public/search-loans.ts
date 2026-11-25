import { asc, desc, sql } from "drizzle-orm";
import type { Database } from "../../db/database";
import { loans } from "../infra/schema";

/** Contrato achado pela busca global (E17 D3). */
export type LoanSearchHit = {
  readonly id: string;
  readonly loanNumber: string;
  readonly personId: string;
  readonly status: string;
  /** Número do contrato igual à busca: vem antes na ordenação. */
  readonly exact: boolean;
};

/** Contratos pelo número (trecho, ex.: "2026-00" ou "0001"); o igual vem primeiro, depois o mais novo. */
export async function searchLoansByNumber(db: Database, text: string, limit: number): Promise<LoanSearchHit[]> {
  const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const exact = sql<boolean>`${loans.loanNumber} = ${text}`;
  return db
    .select({
      id: loans.id,
      loanNumber: loans.loanNumber,
      personId: loans.personId,
      status: loans.status,
      exact,
    })
    .from(loans)
    .where(sql`${loans.loanNumber} like ${pattern}`)
    .orderBy(desc(exact), desc(loans.loanNumber), asc(loans.id))
    .limit(limit);
}
