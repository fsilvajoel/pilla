import { z } from "zod";
import {
  brazilianNationalPhonePattern,
  cnpjDigitsPattern,
  cpfDigitsPattern,
  cpfVerifierDigit,
  lowercaseUuidPattern,
  repeatedDigitsPattern,
  unmaskedPhonePattern,
} from "./common";

// Validação e forma canônica da chave PIX por tipo (DEF-018). Compartilhada entre web e API para as duas
// validarem igual. Forma canônica: CPF e CNPJ só dígitos, telefone E.164 (+55…), e-mail aparado, aleatória em minúsculas.

export type PixKeyKind = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "RANDOM";

const CNPJ_WEIGHTS_12 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_WEIGHTS_13 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

function cnpjVerifier(cnpj: string, weights: readonly number[]): number {
  let sum = 0;
  weights.forEach((weight, index) => {
    sum += (cnpj.charCodeAt(index) - 48) * weight;
  });
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** CNPJ só com 14 dígitos e os dois dígitos verificadores corretos (sequência repetida é inválida). */
export function isValidCnpj(cnpj: string): boolean {
  if (!cnpjDigitsPattern.test(cnpj) || repeatedDigitsPattern.test(cnpj)) return false;
  return (
    cnpjVerifier(cnpj, CNPJ_WEIGHTS_12) === cnpj.charCodeAt(12) - 48 &&
    cnpjVerifier(cnpj, CNPJ_WEIGHTS_13) === cnpj.charCodeAt(13) - 48
  );
}

/** CPF só com 11 dígitos e os dois dígitos verificadores corretos (RN-P01). */
export function isValidCpfDigits(cpf: string): boolean {
  return (
    cpfDigitsPattern.test(cpf) &&
    !repeatedDigitsPattern.test(cpf) &&
    cpfVerifierDigit(cpf, 9) === cpf.charCodeAt(9) - 48 &&
    cpfVerifierDigit(cpf, 10) === cpf.charCodeAt(10) - 48
  );
}

const emailCheck = z.email().max(140);

/** Telefone brasileiro (com ou sem +55, com ou sem máscara) em E.164; `null` se não for DDD + 8 ou 9 dígitos. */
export function canonicalBrazilianPhone(value: string): string | null {
  const digits = value.replace(/[\s()-]/g, "");
  if (!unmaskedPhonePattern.test(digits)) return null;
  const national = digits.startsWith("+") ? (digits.startsWith("+55") ? digits.slice(3) : "") : digits;
  return brazilianNationalPhonePattern.test(national) ? `+55${national}` : null;
}

export const PIX_KEY_ERROR: Readonly<Record<PixKeyKind, string>> = {
  CPF: "CPF inválido: informe 11 dígitos com dígitos verificadores corretos",
  CNPJ: "CNPJ inválido: informe 14 dígitos com dígitos verificadores corretos",
  PHONE: "Telefone inválido: informe DDD e número (ex.: +5511987654321)",
  EMAIL: "E-mail inválido",
  RANDOM: "Chave aleatória inválida: informe um UUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)",
};

/** Forma canônica da chave para o tipo, ou `null` se o valor não é válido para ele. */
export function canonicalPixKey(type: PixKeyKind, rawValue: string): string | null {
  const value = rawValue.trim();
  switch (type) {
    case "CPF": {
      const digits = value.replace(/[.\-\s]/g, "");
      return isValidCpfDigits(digits) ? digits : null;
    }
    case "CNPJ": {
      const digits = value.replace(/[./\-\s]/g, "");
      return isValidCnpj(digits) ? digits : null;
    }
    case "PHONE":
      return canonicalBrazilianPhone(value);
    case "EMAIL":
      return emailCheck.safeParse(value).success ? value : null;
    case "RANDOM": {
      const lower = value.toLowerCase();
      return lowercaseUuidPattern.test(lower) ? lower : null;
    }
  }
}
