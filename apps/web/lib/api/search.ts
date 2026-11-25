import { searchResponse, type SearchResult } from "@pilla/schemas";
import { apiFetch } from "./client";

/** GET /search?q= (E17 D3): pessoas e contratos juntos, no máximo 8, já ordenados pela API. */
export async function searchAll(q: string): Promise<SearchResult[]> {
  const response = await apiFetch({ path: "/search", query: { q }, schema: searchResponse });
  return response.results;
}
