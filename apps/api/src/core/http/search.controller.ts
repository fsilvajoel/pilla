import { Controller, Get, Inject, Query } from "@nestjs/common";
import { searchQuery, type SearchQuery, type SearchResponse, type SearchResult } from "@pilla/schemas";
import { DATABASE, type Database } from "../../db/database";
import { searchLoansByNumber } from "../../lending/public/search-loans";
import { findPersonNames } from "../../people/public/person-lookup";
import { searchPersons } from "../../people/public/search-persons";
import { cpfFromQuery, MAX_SEARCH_RESULTS, rankHits, type RankedHit } from "../domain/search-results";
import { loanDetail, personDetail } from "./search-messages";
import { ZodValidationPipe } from "./zod-validation.pipe";

/** Busca global do painel (E17 D3): só agrega as portas de leitura de `people` e `lending`; não toca tabela alguma. */
@Controller("search")
export class SearchController {
  private readonly db: Database;

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db;
  }

  @Get()
  async search(@Query(new ZodValidationPipe<SearchQuery>(searchQuery)) query: SearchQuery): Promise<SearchResponse> {
    const text = query.q;
    const cpf = cpfFromQuery(text);
    const [people, loans] = await Promise.all([
      searchPersons(this.db, { text, cpf, limit: MAX_SEARCH_RESULTS }),
      // Um CPF digitado não é número de contrato.
      cpf === null ? searchLoansByNumber(this.db, text, MAX_SEARCH_RESULTS) : Promise.resolve([]),
    ]);
    const names = await findPersonNames(
      this.db,
      loans.map((loan) => loan.personId),
    );
    const hits: RankedHit<SearchResult>[] = [
      ...people.map((person) => ({
        kind: "person" as const,
        exact: person.exact,
        value: {
          kind: "person" as const,
          id: person.id,
          label: person.fullName,
          detail: personDetail(person.cpfLast3),
        },
      })),
      ...loans.map((loan) => ({
        kind: "loan" as const,
        exact: loan.exact,
        value: {
          kind: "loan" as const,
          id: loan.id,
          label: loan.loanNumber,
          detail: loanDetail(names.get(loan.personId), loan.status),
        },
      })),
    ];
    return { results: rankHits(hits).map((hit) => hit.value) };
  }
}
