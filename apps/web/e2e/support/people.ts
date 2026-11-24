import { expect, request as playwrightRequest, type APIRequestContext } from "@playwright/test";

// Dados de e2e criados pela API (porta 3101 do playwright.config.ts), sem depender do seed do banco de dev.
// A API não exclui pessoa: as pessoas criadas aqui têm nome e CPF únicos por execução e permanecem no banco.

export const apiBase = "http://127.0.0.1:3101/api/v1";

/** CPF válido (dígitos verificadores) a partir de 9 dígitos; fictício, nunca um CPF real (travas §4.7). */
export function cpfFrom(base: string): string {
  const digits = base.split("").map(Number);
  const check = (len: number): number => {
    const sum = digits.slice(0, len).reduce((acc, d, i) => acc + d * (len + 1 - i), 0);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  digits.push(check(9));
  digits.push(check(10));
  return digits.join("");
}

let counter = 0;

/** 9 dígitos únicos por chamada (relógio + contador), para nomes e CPFs que não colidem entre execuções. */
export function uniqueSeed(): string {
  counter += 1;
  return String((Date.now() * 10 + counter) % 1_000_000_000).padStart(9, "0");
}

export interface E2ePerson {
  id: string;
  fullName: string;
}

export function newApiContext(): Promise<APIRequestContext> {
  return playwrightRequest.newContext();
}

/** Cria uma pessoa pela API com nome "<label> <seed>" e CPF fictício único; devolve o id e o nome para a tela. */
export async function createPerson(api: APIRequestContext, label: string): Promise<E2ePerson> {
  const seed = uniqueSeed();
  const fullName = `${label} ${seed}`;
  const response = await api.post(`${apiBase}/people`, {
    data: { fullName, cpf: cpfFrom(seed), phone: "+5511987654321" },
  });
  expect(response.status()).toBe(201);
  const body: unknown = await response.json();
  const id = typeof body === "object" && body !== null && "id" in body ? body.id : undefined;
  if (typeof id !== "string") throw new Error("A API não devolveu o id da pessoa criada.");
  return { id, fullName };
}
