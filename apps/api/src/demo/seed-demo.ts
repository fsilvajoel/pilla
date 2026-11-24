import { fakeCpf } from "@pilla/schemas";
import { z } from "zod";

/** Marcador de tudo que o seed cria (observações da pessoa e do contrato); o seed nunca apaga nem altera o que não é dele. */
export const DEMO_MARKER = "demo";

/** Chave de idempotência do aporte inicial: repetir o seed não lança um segundo aporte. */
export const DEMO_CAPITAL_KEY = "demo-aporte-inicial";
export const DEMO_CAPITAL_CENTS = 5_000_000;

export type DemoResponse = { readonly status: number; readonly body: unknown };
export type DemoRequest = {
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
};

/** Transporte HTTP mínimo; o seed só fala com a API pelas rotas públicas, então toda regra de negócio vale. */
export type DemoClient = (method: string, path: string, request?: DemoRequest) => Promise<DemoResponse>;

export type DemoSummary = {
  readonly people: number;
  readonly createdPeople: number;
  readonly createdLoans: number;
  readonly skippedLoans: number;
};

type DemoPerson = { readonly name: string; readonly seed: number; readonly referrer?: number };

// CPFs fictícios e estáveis (fakeCpf): o mesmo seed sempre dá o mesmo CPF, e é por ele que a pessoa é reconhecida.
const PEOPLE: readonly DemoPerson[] = [
  { name: "Marina Teixeira", seed: 910_000_001 % 1_000_000_000 },
  { name: "Rogério Albuquerque", seed: 910_000_002 % 1_000_000_000, referrer: 0 },
  { name: "Patrícia Moraes", seed: 910_000_003 % 1_000_000_000 },
  { name: "Leandro Vasconcelos", seed: 910_000_004 % 1_000_000_000 },
  { name: "Simone Carvalho", seed: 910_000_005 % 1_000_000_000, referrer: 3 },
  { name: "Henrique Duarte", seed: 910_000_006 % 1_000_000_000 },
  { name: "Aline Figueiredo", seed: 910_000_007 % 1_000_000_000 },
  { name: "Caio Bittencourt", seed: 910_000_008 % 1_000_000_000 },
];

const idBody = z.object({ id: z.string() });
const paymentBody = z.object({ id: z.string(), version: z.number() });
const loanBody = z.object({ id: z.string(), version: z.number() });
const accountList = z.object({ items: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean() })) });
const personList = z.object({ items: z.array(z.object({ id: z.string(), cpf: z.string().nullable() })) });
const loanList = z.object({ items: z.array(z.object({ id: z.string() })) });
const terms = z.object({ lateFeeBps: z.number(), lateInterestMonthlyBps: z.number(), gracePeriodDays: z.number() });
const quote = z.object({ amountCents: z.number() });

/** Hoje em Brasília (YYYY-MM-DD) somado a `days` dias de calendário. */
export function brasiliaDate(now: Date, days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

async function ok(call: Promise<DemoResponse>, expected: number, what: string): Promise<unknown> {
  const response = await call;
  if (response.status !== expected) {
    throw new Error(`${what}: a API respondeu ${String(response.status)} (esperado ${String(expected)})`);
  }
  return response.body;
}

/**
 * Dados coerentes para teste manual das telas (pessoas, aporte e contratos em vários estados), criados só pela API.
 * Idempotente: pessoa é reconhecida pelo CPF fictício, o aporte pela chave de idempotência e os contratos de uma
 * pessoa só são criados se ela ainda não tem nenhum. Não apaga nada.
 */
export async function seedDemo(client: DemoClient, now: Date = new Date()): Promise<DemoSummary> {
  const accounts = accountList.parse(await ok(client("GET", "/accounts"), 200, "listar contas"));
  const account = accounts.items.find((item) => item.active && item.name === "Conta principal");
  if (account === undefined) throw new Error("Conta principal não encontrada: rode db:seed antes");
  await ok(
    client("POST", `/accounts/${account.id}/entries`, {
      headers: { "Idempotency-Key": DEMO_CAPITAL_KEY },
      body: {
        type: "CAPITAL_IN",
        amountCents: DEMO_CAPITAL_CENTS,
        entryDate: brasiliaDate(now, -60),
        justification: `${DEMO_MARKER}: aporte inicial`,
      },
    }),
    201,
    "aporte inicial",
  );

  const ids: string[] = [];
  let createdPeople = 0;
  for (const person of PEOPLE) {
    const cpf = fakeCpf(person.seed);
    const found = personList.parse(await ok(client("GET", `/people?search=${cpf}`), 200, "buscar pessoa"));
    const existing = found.items.find((item) => item.cpf === cpf);
    if (existing !== undefined) {
      ids.push(existing.id);
      continue;
    }
    const referrerId = person.referrer === undefined ? undefined : ids[person.referrer];
    const created = idBody.parse(
      await ok(
        client("POST", "/people", {
          body: {
            fullName: person.name,
            cpf,
            phone: `+55119${String(person.seed).slice(-8)}`,
            notes: DEMO_MARKER,
            ...(referrerId === undefined ? {} : { referredById: referrerId }),
          },
        }),
        201,
        `criar ${person.name}`,
      ),
    );
    ids.push(created.id);
    createdPeople += 1;
  }

  const defaults = terms.parse(await ok(client("GET", "/settings/default-terms"), 200, "padrões de encargos"));
  const draft = async (personId: string, principalCents: number, firstDueDate: string) =>
    loanBody.parse(
      await ok(
        client("POST", "/loans", {
          body: {
            personId,
            type: "INSTALLMENT",
            principalCents,
            monthlyInterestRateBps: 633,
            installmentCount: 3,
            frequency: { unit: "MONTH", interval: 1 },
            firstDueDate,
            lateFeeBps: defaults.lateFeeBps,
            lateInterestMonthlyBps: defaults.lateInterestMonthlyBps,
            gracePeriodDays: defaults.gracePeriodDays,
            internalNotes: DEMO_MARKER,
          },
        }),
        201,
        "criar contrato",
      ),
    );
  const activate = (loan: { id: string; version: number }, disbursedAt: string) =>
    ok(
      client("POST", `/loans/${loan.id}/activate`, {
        headers: { "If-Match": String(loan.version) },
        body: { disbursedAt, accountId: account.id },
      }),
      200,
      "ativar contrato",
    );

  // Uma situação por pessoa (índice): 0 e 1 rascunho; 2 ativo em dia; 3 ativo com parcela vencida;
  // 4 ativo com renovação em rascunho; 5 quitado; 6 cancelado; 7 sem contrato.
  const scenarios: Readonly<Record<number, (personId: string) => Promise<void>>> = {
    0: async (personId) => {
      await draft(personId, 250_000, brasiliaDate(now, 30));
    },
    1: async (personId) => {
      await draft(personId, 400_000, brasiliaDate(now, 45));
    },
    2: async (personId) => {
      await activate(await draft(personId, 300_000, brasiliaDate(now, 20)), brasiliaDate(now, -10));
    },
    3: async (personId) => {
      await activate(await draft(personId, 200_000, brasiliaDate(now, -20)), brasiliaDate(now, -50));
    },
    4: async (personId) => {
      const loan = await draft(personId, 500_000, brasiliaDate(now, 10));
      await activate(loan, brasiliaDate(now, -20));
      await ok(
        client("POST", `/loans/${loan.id}/renew`, { body: { firstDueDate: brasiliaDate(now, 40) } }),
        201,
        "renovar contrato",
      );
    },
    5: async (personId) => {
      const loan = await draft(personId, 150_000, brasiliaDate(now, 25));
      await activate(loan, brasiliaDate(now, -5));
      const due = quote.parse(
        await ok(client("GET", `/loans/${loan.id}/payoff-quote?date=${brasiliaDate(now, 0)}`), 200, "quitação"),
      );
      const payment = paymentBody.parse(
        await ok(
          client("POST", "/payments", {
            body: {
              loanId: loan.id,
              accountId: account.id,
              amountCents: due.amountCents,
              method: "PIX",
              paidAt: brasiliaDate(now, 0),
            },
          }),
          201,
          "registrar pagamento",
        ),
      );
      await ok(
        client("POST", `/payments/${payment.id}/confirm`, {
          headers: { "If-Match": String(payment.version) },
          body: {},
        }),
        200,
        "confirmar pagamento",
      );
    },
    6: async (personId) => {
      const loan = await draft(personId, 100_000, brasiliaDate(now, 30));
      await ok(
        client("POST", `/loans/${loan.id}/cancel`, { headers: { "If-Match": String(loan.version) } }),
        200,
        "cancelar contrato",
      );
    },
  };

  let createdLoans = 0;
  let skippedLoans = 0;
  for (const [index, personId] of ids.entries()) {
    const scenario = scenarios[index];
    if (scenario === undefined) continue;
    const existing = loanList.parse(await ok(client("GET", `/loans?personId=${personId}`), 200, "contratos da pessoa"));
    if (existing.items.length > 0) {
      skippedLoans += 1;
      continue;
    }
    await scenario(personId);
    createdLoans += 1;
  }
  return { people: ids.length, createdPeople, createdLoans, skippedLoans };
}

/** Cliente `fetch` para a API em `baseUrl` (com o prefixo /api/v1), com corpo JSON. */
export function fetchClient(baseUrl: string): DemoClient {
  return async (method, path, request = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...request.headers },
      body: JSON.stringify(request.body),
    });
    const text = await response.text();
    const body: unknown = text === "" ? null : JSON.parse(text);
    return { status: response.status, body };
  };
}
