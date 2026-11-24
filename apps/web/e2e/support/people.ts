import { expect, request as playwrightRequest, type APIRequestContext } from "@playwright/test";
import { fakeCpf } from "@pilla/schemas";

// Dados de e2e criados pela API (porta 3101 do playwright.config.ts), sem depender do seed do banco de dev.
// A API não exclui pessoa: as pessoas criadas aqui têm nome e CPF únicos por execução e permanecem no banco.

export const apiBase = "http://127.0.0.1:3101/api/v1";

let counter = 0;

/** 9 dígitos únicos por chamada (relógio + contador), para nomes e CPFs que não colidem entre execuções. */
export function uniqueSeed(): string {
  counter += 1;
  return String((Date.now() * 10 + counter) % 1_000_000_000).padStart(9, "0");
}

export interface E2ePerson {
  id: string;
  fullName: string;
  /** CPF só com dígitos; vazio quando a pessoa foi criada sem CPF. */
  cpf: string;
}

/** Contexto de API; com `storageState` leva a sessão do ADMIN (modo PILLA_E2E_AUTH=1, em que a API exige login). */
export function newApiContext(storageState?: string): Promise<APIRequestContext> {
  return playwrightRequest.newContext(storageState === undefined ? {} : { storageState });
}

/** Cria uma pessoa pela API com nome "<label> <seed>" e CPF fictício único; devolve o id e o nome para a tela. */
export async function createPerson(api: APIRequestContext, label: string): Promise<E2ePerson> {
  return postPerson(api, label, true);
}

/** Como `createPerson`, mas sem CPF (a ficha aceita pessoa sem CPF). */
export async function createPersonWithoutCpf(api: APIRequestContext, label: string): Promise<E2ePerson> {
  return postPerson(api, label, false);
}

async function postPerson(api: APIRequestContext, label: string, withCpf: boolean): Promise<E2ePerson> {
  const seed = uniqueSeed();
  const fullName = `${label} ${seed}`;
  const cpf = withCpf ? fakeCpf(Number(seed)) : "";
  const response = await api.post(`${apiBase}/people`, {
    data: { fullName, ...(withCpf ? { cpf } : {}), phone: "+5511987654321" },
  });
  expect(response.status()).toBe(201);
  const body: unknown = await response.json();
  const id = typeof body === "object" && body !== null && "id" in body ? body.id : undefined;
  if (typeof id !== "string") throw new Error("A API não devolveu o id da pessoa criada.");
  return { id, fullName, cpf };
}
