import { cents, formatReais } from "@pilla/finance";

/** Maior valor digitável: R$ 999.999.999,99 (9 dígitos na parte inteira, 2 de centavos). */
export const MAX_CENTS = 99_999_999_999;
const MAX_INTEGER_DIGITS = 9;

interface MoneyText {
  /** Dígitos da parte inteira, sem zeros à esquerda e no limite. Vazio se não há. */
  readonly integer: string;
  /** Centavos digitados (até 2 dígitos), ou null se o texto não tem vírgula nem decimal com ponto. */
  readonly fraction: string | null;
}

/** Lê o texto do campo: vírgula separa os centavos; sem vírgula, ponto com 1 ou 2 dígitos no fim também é decimal. */
function readMoneyText(raw: string): MoneyText {
  const text = raw.replace(/R\$/g, "").trim();
  const comma = text.indexOf(",");
  if (comma !== -1) {
    return {
      integer: limitInteger(text.slice(0, comma)),
      fraction: text
        .slice(comma + 1)
        .replace(/\D/g, "")
        .slice(0, 2),
    };
  }
  const decimal = /\.(\d{1,2})$/.exec(text);
  if (decimal) {
    const [, digits = ""] = decimal;
    return { integer: limitInteger(text.slice(0, decimal.index)), fraction: digits };
  }
  return { integer: limitInteger(text), fraction: null };
}

/** Só dígitos, sem zeros à esquerda, até o limite de dígitos inteiros (o excedente é descartado). */
function limitInteger(text: string): string {
  return text.replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_INTEGER_DIGITS);
}

/** "1000" vira "1.000". */
function groupThousands(integer: string): string {
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Máscara enquanto digita: os dígitos são reais inteiros e ganham ponto de milhar ("1000" vira "1.000"); a vírgula
 * começa os centavos, com até 2 dígitos ("1000,5" fica "1.000,5"). Vazio ou zero sem vírgula fica vazio. Colar
 * "R$ 1.234,56" ou "1234.56" também funciona ("10.5" vira "10,5"). Passou de R$ 999.999.999,99, o excedente é descartado.
 */
export function maskMoneyInput(raw: string): string {
  const { integer, fraction } = readMoneyText(raw);
  if (integer === "" && fraction === null) return "";
  const wholeText = integer === "" ? "0" : groupThousands(integer);
  return fraction === null ? wholeText : `${wholeText},${fraction}`;
}

/** No blur: completa os centavos com duas casas ("1.000,5" vira "1.000,50"; "1000" vira "1.000,00"). Vazio segue vazio. */
export function completeMoneyInput(masked: string): string {
  const { integer, fraction } = readMoneyText(masked);
  if (integer === "" && fraction === null) return "";
  const wholeText = integer === "" ? "0" : groupThousands(integer);
  return `${wholeText},${(fraction ?? "").padEnd(2, "0")}`;
}

/** Centavos inteiros em texto pt-BR com milhar e duas casas ("1.000,00"); zero vira "0,00". */
export function formatCentsInput(value: number): string {
  return formatReais(cents(BigInt(value)));
}

/** Inverso da máscara: texto digitado ou completo vira centavos inteiros; vazio vale zero. */
export function parseCentsInput(masked: string): number {
  const { integer, fraction } = readMoneyText(masked);
  const reais = Number(integer === "" ? "0" : integer);
  return reais * 100 + Number((fraction ?? "").padEnd(2, "0"));
}

/**
 * Posição do cursor no texto mascarado: conta os dígitos e a vírgula que estavam antes do cursor no texto digitado e
 * põe o cursor depois da mesma quantidade no texto formatado. Sem âncora antes do cursor fica no início; se o limite
 * descartou âncoras, fica no fim.
 */
export function caretPosition(raw: string, caret: number, masked: string): number {
  const anchors = countAnchors(raw.slice(0, caret));
  if (anchors === 0) return 0;
  let seen = 0;
  for (let index = 0; index < masked.length; index += 1) {
    if (isAnchor(masked.charAt(index))) {
      seen += 1;
      if (seen === anchors) return index + 1;
    }
  }
  return masked.length;
}

const ANCHOR = /[\d,]/;

function isAnchor(char: string): boolean {
  return ANCHOR.test(char);
}

function countAnchors(text: string): number {
  return text.replace(/[^\d,]/g, "").length;
}
