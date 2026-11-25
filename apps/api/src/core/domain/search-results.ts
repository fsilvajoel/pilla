// Regras puras da busca global (E17 D3): CPF digitado, ordem e corte dos resultados.

export const MAX_SEARCH_RESULTS = 8;

const CPF_LENGTH = 11;

/** CPF (11 dígitos) quando a busca é só dígitos e pontuação; letra junto com dígito vale só como nome/contrato. */
export function cpfFromQuery(query: string): string | null {
  if (!/^[\d.\-\s]+$/.test(query)) return null;
  const digits = query.replace(/\D/g, "");
  return digits.length === CPF_LENGTH ? digits : null;
}

export type RankedHit<T> = { readonly kind: "person" | "loan"; readonly exact: boolean; readonly value: T };

/** Exatos primeiro, depois pessoas, depois contratos (A4); dentro de cada grupo vale a ordem recebida; corta em 8. */
export function rankHits<T>(hits: readonly RankedHit<T>[], max: number = MAX_SEARCH_RESULTS): RankedHit<T>[] {
  const weight = (hit: RankedHit<T>): number => (hit.exact ? 0 : 2) + (hit.kind === "person" ? 0 : 1);
  return hits
    .map((hit, index) => ({ hit, index }))
    .sort((a, b) => weight(a.hit) - weight(b.hit) || a.index - b.index)
    .slice(0, max)
    .map(({ hit }) => hit);
}
