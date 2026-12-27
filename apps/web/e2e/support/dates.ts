/** Converte "AAAA-MM-DD" para o "DD/MM/AAAA" que os campos de data do web esperam. */
export function toBrDate(isoDate: string): string {
  return isoDate.split("-").reverse().join("/");
}
