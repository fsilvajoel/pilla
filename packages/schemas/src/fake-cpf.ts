import { cpfVerifierDigit, repeatedDigitsPattern } from "./common";

/**
 * CPF fictício e válido para testes (travas.md §4.7, RN-P01): os 9 primeiros dígitos são `seed` com zeros à
 * esquerda e os 2 últimos são os dígitos verificadores. Mesmo `seed`, mesmo CPF. Lança `RangeError` se `seed`
 * não for inteiro entre 0 e 999_999_999 ou se os 9 dígitos forem todos iguais (não existe CPF válido assim).
 */
export function fakeCpf(seed: number): string {
  if (!Number.isInteger(seed) || seed < 0 || seed > 999_999_999) {
    throw new RangeError(`seed must be an integer between 0 and 999999999, got ${String(seed)}`);
  }
  const base = String(seed).padStart(9, "0");
  if (repeatedDigitsPattern.test(base)) {
    throw new RangeError(`seed ${base} has all digits equal, no valid CPF exists`);
  }
  const first = cpfVerifierDigit(base, 9);
  const second = cpfVerifierDigit(`${base}${String(first)}`, 10);
  return `${base}${String(first)}${String(second)}`;
}
