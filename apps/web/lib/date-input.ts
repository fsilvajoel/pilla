// Conversão entre o texto digitado (DD/MM/AAAA) e o valor enviado ao servidor (ISO AAAA-MM-DD). DEF-016.

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/;

function isRealDate(year: number, month: number, day: number): boolean {
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCFullYear(year); // anos < 100 não podem virar 19xx
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Máscara de digitação: mantém só dígitos (até 8) e insere as barras. */
export function maskDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** DD/MM/AAAA para AAAA-MM-DD; null se incompleta ou inexistente (31/02, 29/02 em ano comum). */
export function brToIso(br: string): string | null {
  const match = BR_PATTERN.exec(br);
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (!isRealDate(year, month, day)) return null;
  const [, d = "", m = "", y = ""] = match;
  return `${y}-${m}-${d}`;
}

/** AAAA-MM-DD para DD/MM/AAAA; texto vazio se inválida. */
export function isoToBr(iso: string): string {
  const match = ISO_PATTERN.exec(iso);
  if (!match) return "";
  if (!isRealDate(Number(match[1]), Number(match[2]), Number(match[3]))) return "";
  const [, y = "", m = "", d = ""] = match;
  return `${d}/${m}/${y}`;
}

/** Data local do calendário (meio-dia, sem deslocamento de fuso) a partir de uma ISO válida. */
export function isoToDate(iso: string): Date | undefined {
  if (isoToBr(iso) === "") return undefined;
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1, 12);
}

/** Data local do calendário para ISO AAAA-MM-DD. */
export function dateToIso(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
