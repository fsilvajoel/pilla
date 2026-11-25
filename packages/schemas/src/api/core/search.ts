import { z } from "zod";
import { idSchema } from "../../common";

/** Consulta de GET /search (E17 D3): `q` aparado, de 2 a 60 caracteres. */
export const searchQuery = z.strictObject({ q: z.string().trim().min(2).max(60) });
export type SearchQuery = z.infer<typeof searchQuery>;

const MAX_RESULTS = 8;

/** Resultado da busca global: pessoa ou contrato. `detail` nunca traz o CPF inteiro (só os 3 últimos dígitos). */
export const searchResultSchema = z.strictObject({
  kind: z.enum(["person", "loan"]),
  id: idSchema,
  label: z.string().min(1),
  detail: z.string().min(1),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

/** Resposta 200 de GET /search: no máximo 8 resultados (exatos primeiro, depois pessoas, depois contratos). */
export const searchResponse = z.strictObject({ results: z.array(searchResultSchema).max(MAX_RESULTS) });
export type SearchResponse = z.infer<typeof searchResponse>;
