import type { SearchResult } from "@pilla/schemas";

/** Menos que isto não chama a API (E17-F06 A2; o schema da API também exige 2). */
export const MIN_QUERY_LENGTH = 2;
/** Espera após a última tecla antes de buscar. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Consulta como a API a lê: sem espaços nas pontas. */
export function normalizeQuery(raw: string): string {
  return raw.trim();
}

/** Só busca com 2 caracteres ou mais (depois de aparar). */
export function canSearch(raw: string): boolean {
  return normalizeQuery(raw).length >= MIN_QUERY_LENGTH;
}

/** O mínimo do alvo do evento que importa para saber se a pessoa está digitando. */
export interface KeyTarget {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
}

const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Foco em campo de texto, lista suspensa ou área editável: aí `/` é caractere, não atalho. */
export function isTextEntryTarget(target: KeyTarget | null): boolean {
  if (target === null) return false;
  if (target.isContentEditable === true) return true;
  return target.tagName !== undefined && TEXT_TAGS.has(target.tagName.toUpperCase());
}

export interface SlashKeyEvent {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly target: KeyTarget | null;
}

/** `/` sem modificador e fora de campo de texto abre a busca (A1). */
export function shouldCaptureSlash(event: SlashKeyEvent): boolean {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return false;
  return !isTextEntryTarget(event.target);
}

/** Rota de detalhe do resultado (Enter abre). */
export function resultHref(result: Pick<SearchResult, "kind" | "id">): string {
  const base = result.kind === "person" ? "/pessoas" : "/emprestimos";
  return `${base}/${encodeURIComponent(result.id)}`;
}

export interface SearchGroups {
  readonly people: readonly SearchResult[];
  readonly loans: readonly SearchResult[];
}

/** Separa em Pessoas e Contratos, mantendo a ordem da API dentro de cada grupo. */
export function groupResults(results: readonly SearchResult[]): SearchGroups {
  return {
    people: results.filter((result) => result.kind === "person"),
    loans: results.filter((result) => result.kind === "loan"),
  };
}

/** Texto do estado vazio (A4). */
export function emptyMessage(raw: string): string {
  return `Nada encontrado para “${normalizeQuery(raw)}”`;
}
