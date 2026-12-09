import { cents, formatReais } from "@pilla/finance";

/** Maior valor digitável: R$ 999.999.999,99 (11 dígitos). Cabe com folga em bigint no banco e em number seguro no JS. */
export const MAX_CENTS = 99_999_999_999;
const MAX_DIGITS = 11;

/**
 * Máscara de campo de dinheiro, estilo caixa: só dígitos, entram pela direita e os dois últimos são centavos.
 * Vazio ou zero vira "" (campo sem valor). Separadores, "R$" e espaços colados são ignorados. Passou de
 * R$ 999.999.999,99, os dígitos extras são descartados.
 */
export function maskMoneyInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, MAX_DIGITS).replace(/^0+/, "");
  if (digits === "") return "";
  return formatCentsInput(Number(digits));
}

/** Centavos inteiros em texto pt-BR com milhar e duas casas ("1.000,00"); zero vira "0,00". */
export function formatCentsInput(value: number): string {
  return formatReais(cents(BigInt(value)));
}

/** Inverso da máscara: texto mascarado vira centavos inteiros; vazio vale zero. */
export function parseCentsInput(masked: string): number {
  const digits = masked.replace(/\D/g, "");
  return digits === "" ? 0 : Number(digits);
}
