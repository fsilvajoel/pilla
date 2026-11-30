/** Versão do cabeçalho `If-Match` (`3` ou `"3"`); null quando falta ou não é um inteiro (E10 D9). */
export function ifMatchVersion(header: string | undefined): number | null {
  const match = /^"?(\d+)"?$/.exec(header?.trim() ?? "");
  return match?.[1] === undefined ? null : Number(match[1]);
}
