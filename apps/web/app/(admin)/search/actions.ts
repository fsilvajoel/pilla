"use server";

import type { SearchResult } from "@pilla/schemas";
import { searchAll } from "@/lib/api/search";
import { canSearch, normalizeQuery } from "@/lib/global-search";

export type SearchActionResult =
  { readonly ok: true; readonly results: readonly SearchResult[] } | { readonly ok: false };

/** Busca global do header: o navegador não chama a API (ADR-0013), então passa por esta ação. */
export async function searchAction(q: string): Promise<SearchActionResult> {
  if (!canSearch(q)) return { ok: true, results: [] };
  try {
    return { ok: true, results: await searchAll(normalizeQuery(q)) };
  } catch {
    return { ok: false };
  }
}
