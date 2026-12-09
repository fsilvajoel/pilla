import { randomInt } from "node:crypto";
import { cpfVerifierDigit } from "@pilla/schemas";

/** Domínio reservado (RFC 2606): nenhum e-mail coringa chega a uma caixa de correio real. */
const CORINGA_EMAIL_DOMAIN = "pilla.invalid";

/**
 * CPF coringa (caminho B): 9 dígitos sorteados e os 2 verificadores corretos, para passar na mesma validação do CPF real.
 * Sequência repetida ("00000000000") não sai. Não garante unicidade: quem chama confere no banco.
 */
export function coringaCpfFrom(nextDigit: () => number): string {
  for (;;) {
    let base = "";
    for (let i = 0; i < 9; i++) base += String(nextDigit());
    if (/^(\d)\1*$/.test(base)) continue;
    const cpf = `${base}${String(cpfVerifierDigit(base, 9))}`;
    return `${cpf}${String(cpfVerifierDigit(cpf, 10))}`;
  }
}

export function randomCoringaCpf(): string {
  return coringaCpfFrom(() => randomInt(10));
}

/** Sorteia CPFs coringa até achar um que `isTaken` diga livre; desiste após `attempts` tentativas. */
export async function freeCoringaCpf(
  isTaken: (cpf: string) => Promise<boolean>,
  draw: () => number = () => randomInt(10),
  attempts = 5,
): Promise<string> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const cpf = coringaCpfFrom(draw);
    if (!(await isTaken(cpf))) return cpf;
  }
  throw new Error("não foi possível sortear CPF coringa livre");
}

/** E-mail coringa de uma pessoa: derivado do id (único), no domínio reservado `.invalid`. */
export function coringaEmail(personId: string): string {
  return `sem-email-${personId}@${CORINGA_EMAIL_DOMAIN}`;
}
