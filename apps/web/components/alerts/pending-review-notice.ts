/**
 * Aviso do bloco de pendentes (DEC-E13-01 b): a API devolve no máximo 200 itens, mas `count` cobre todos.
 * Quando o total passa dos itens mostrados, diz quantos aparecem; senão não há aviso.
 */
export function pendingReviewTruncationNotice(count: number, shown: number): string | undefined {
  return count > shown ? `Mostrando os ${String(shown)} mais antigos de ${String(count)}` : undefined;
}
