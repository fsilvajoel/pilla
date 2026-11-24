// Normalização de texto para busca por nome: minúsculas e sem acento (sem depender da extensão `unaccent`).

const ACCENTED = "ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ";
const PLAIN = "AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn";

/** Pares acento/letra simples; o banco aplica o mesmo mapa com `translate` (funciona no PGlite e no Postgres). */
export const FOLD_FROM = ACCENTED;
export const FOLD_TO = PLAIN;

/** Minúsculas sem acento, igual ao fold que o banco aplica em full_name. */
export function foldText(value: string): string {
  return Array.from(value, (char) => {
    const at = ACCENTED.indexOf(char);
    return at < 0 ? char : PLAIN.charAt(at);
  })
    .join("")
    .toLowerCase();
}

/** Escapa `\`, `%` e `_` para o texto entrar literal num `like`. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
