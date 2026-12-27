import type { AccountStatementEntry } from "@pilla/schemas";

/** Tamanho da página do extrato (RF-31): 20 lançamentos por carregamento. */
export const STATEMENT_PAGE_SIZE = 20;

/**
 * Acrescenta a página nova abaixo da atual, sem repetir ids e sem reordenar nem perder itens (RF-31).
 * Puro: devolve um novo array com current seguido dos itens de incoming cujo id ainda não está em current.
 */
export function appendStatementPage(
  current: readonly AccountStatementEntry[],
  incoming: readonly AccountStatementEntry[],
): AccountStatementEntry[] {
  const ids = new Set(current.map((entry) => entry.id));
  return [...current, ...incoming.filter((entry) => !ids.has(entry.id))];
}
