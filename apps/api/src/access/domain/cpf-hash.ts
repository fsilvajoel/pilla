import { createHash } from "node:crypto";

/** SHA-256 simples (hex, 64) do CPF digitado (E15 D5, resposta do PM de 24/11: sem chave); o CPF nunca é gravado. */
export function hashCpf(cpf: string): string {
  return createHash("sha256").update(cpf).digest("hex");
}
