import { asc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { escapeLike, foldText, FOLD_FROM, FOLD_TO } from "../domain/fold-text";
import { persons } from "../infra/schema";

/** Pessoa achada pela busca global (E17 D3). O CPF inteiro nunca sai de `people`: só os 3 últimos dígitos. */
export type PersonSearchHit = {
  readonly id: string;
  readonly fullName: string;
  /** 3 últimos dígitos do CPF; `null` quando a pessoa não tem CPF (importadas). */
  readonly cpfLast3: string | null;
  /** Nome igual à busca (sem acento e sem maiúscula) ou CPF igual: vem antes na ordenação. */
  readonly exact: boolean;
};

export type PersonSearchInput = {
  /** Texto digitado, já aparado. */
  readonly text: string;
  /** CPF com 11 dígitos quando a busca é um CPF; então só a igualdade exata vale. */
  readonly cpf: string | null;
  readonly limit: number;
};

/**
 * Pessoas por nome parcial (sem acento e sem maiúscula, via `translate`: a extensão `unaccent` não existe no PGlite
 * e exigiria migração) ou por CPF exato. Ordem: exatas, depois nome e id.
 */
export async function searchPersons(
  db: PgDatabase<PgQueryResultHKT>,
  input: PersonSearchInput,
): Promise<PersonSearchHit[]> {
  const folded = foldText(input.text);
  const foldedName = sql`lower(translate(${persons.fullName}, ${FOLD_FROM}, ${FOLD_TO}))`;
  const exactName = sql<boolean>`${foldedName} = ${folded}`;
  const condition =
    input.cpf === null ? sql`${foldedName} like ${`%${escapeLike(folded)}%`}` : eq(persons.cpf, input.cpf);
  const exact = input.cpf === null ? exactName : sql<boolean>`${persons.cpf} = ${input.cpf}`;
  const rows = await db
    .select({ id: persons.id, fullName: persons.fullName, cpf: persons.cpf, exact })
    .from(persons)
    .where(condition)
    .orderBy(sql`${exact} desc`, asc(foldedName), asc(persons.id))
    .limit(input.limit);
  return rows.map((row) => ({
    id: row.id,
    fullName: row.fullName,
    cpfLast3: row.cpf === null ? null : row.cpf.slice(-3),
    exact: row.exact,
  }));
}
