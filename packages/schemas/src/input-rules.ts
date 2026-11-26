import {
  dotDecimalPattern,
  oneDecimalCommaPattern,
  ratePercentPattern,
  reaisTextPattern,
  thousandsDigitsPattern,
  wholeDigitsPattern,
} from "./common";

/**
 * Entrada numérica única da UI (DEF-013, DEF-015, DEF-021): todo campo de valor, taxa ou inteiro digitado pelo
 * ADMIN passa por aqui, para "1000", "1000,5", "1.000,00", "6", "6,5" e "6.5" valerem igual em todas as telas.
 * Funções puras; os formulários usam os `validate*` como regra do react-hook-form (`register(campo, { validate })`)
 * e os `parse*` na conversão para o corpo da API.
 */

/**
 * Põe o texto de valor ou taxa no formato canônico (duas casas, vírgula) quando o ADMIN digita de forma natural:
 * "5000" e "5.000" viram "5000,00" e "5.000,00", "6,5" vira "6,50" e "6.5" (ponto com até duas casas) vira "6,50".
 * Qualquer outro texto passa como veio (sem espaços nas pontas) e continua sujeito às mesmas validações.
 */
export function normalizeDecimalText(text: string): string {
  const t = text.trim();
  if (wholeDigitsPattern.test(t) || thousandsDigitsPattern.test(t)) return `${t},00`;
  if (oneDecimalCommaPattern.test(t)) return `${t}0`;
  if (dotDecimalPattern.test(t)) {
    const [whole = "", frac = ""] = t.split(".");
    return `${whole},${frac.padEnd(2, "0")}`;
  }
  return t;
}

/** Texto em reais ("1.234,56") vira centavos; fora do formato vira null. */
function reaisTextToCents(text: string): number | null {
  const match = reaisTextPattern.exec(text);
  if (!match) return null;
  const [, integer = "", fraction = ""] = match;
  return Number(BigInt(integer.replaceAll(".", "")) * 100n + BigInt(fraction.padEnd(2, "0")));
}

/** Valor em reais vira centavos inteiros positivos; vazio, texto fora do formato, zero ou negativo vira null. */
export function parsePositiveCents(text: string): number | null {
  const value = reaisTextToCents(normalizeDecimalText(text));
  return value !== null && value > 0 ? value : null;
}

/** Taxa em % ("6", "6,5", "6.33", "6,33") vira bps (633); fora de 0,00 a 99,99 ou com mais de duas casas vira null. */
export function parseRateBps(text: string): number | null {
  const normalized = normalizeDecimalText(text);
  if (!ratePercentPattern.test(normalized)) return null;
  return reaisTextToCents(normalized);
}

/** Inteiro só com dígitos (espaços nas pontas ignorados), maior ou igual a `min`; fora disso vira null. */
export function parseWholeNumber(text: string, min: number): number | null {
  const t = text.trim();
  if (!wholeDigitsPattern.test(t)) return null;
  const value = Number(t);
  return value >= min ? value : null;
}

export const MONEY_ERROR = "Informe um valor maior que zero, como 1.500,00.";
export const RATE_ERROR = "Informe a taxa de 0 a 99,99%, como 6,33.";
export const DATE_ERROR = "Informe a data.";

/** Regra de campo de dinheiro (positivo): mensagem do erro, ou `true` se válido (formato do `validate` do RHF). */
export function validateMoney(text: string): true | string {
  return parsePositiveCents(text) === null ? MONEY_ERROR : true;
}

/** Regra de campo de taxa (%), de 0 a 99,99 com até duas casas. */
export function validateRate(text: string): true | string {
  return parseRateBps(text) === null ? RATE_ERROR : true;
}

/** Regra de campo inteiro com mínimo `min` (ex.: nº de parcelas ≥ 1, carência ≥ 0). */
export function validateWholeNumber(min: number): (text: string) => true | string {
  return (text) =>
    parseWholeNumber(text, min) === null ? `Informe um número inteiro a partir de ${String(min)}.` : true;
}

/** Regra de campo de data obrigatória (o `DateField` entrega ISO AAAA-MM-DD, ou vazio se incompleta/inválida). */
export function validateRequiredDate(text: string): true | string {
  return text.trim() === "" ? DATE_ERROR : true;
}
