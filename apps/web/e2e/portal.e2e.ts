import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { fakeCpf } from "@pilla/schemas";
import { apiBase, createPerson, newApiContext, uniqueSeed, type E2ePerson } from "./support/people";
import {
  activateLoan,
  baseAccountId,
  brasiliaDate,
  createDraftLoan,
  type E2eLoan,
  moneyBr,
  registerPayment,
} from "./support/loans-api";
import { confirmPayment, expectNoCpf, maskCpf, setPortalAccess } from "./support/portal";

// E15-F07A: portal do cliente de ponta a ponta (RF-61 a RF-64, CA-09, CA-09b) contra a API e o Postgres reais, com a
// autenticação do ADMIN desligada (modo padrão). Os dados vêm todos da API: o acesso é ligado por PUT /portal-access
// e cada cliente tem nome e CPF únicos. Todas as entradas do navegador saem do mesmo IP (a web não repassa o IP do
// cliente no portal), por isso o spec faz poucas entradas pela tela (limite de 10 por minuto por IP, CA-09b).
test.setTimeout(120_000); // o `next dev` compila cada rota na primeira visita

const unauthorized =
  "Não foi possível entrar com este CPF. Se você acha que deveria ter acesso, fale com quem fez o seu empréstimo.";

let clientA: E2ePerson;
let clientB: E2ePerson;
let withoutAccess: E2ePerson;
let loanA: E2eLoan;
let loanB: E2eLoan;
const paymentCents = 10_000;

test.beforeAll(async () => {
  const api = await newApiContext();
  clientA = await createPerson(api, "Cliente E2E Portal A");
  clientB = await createPerson(api, "Cliente E2E Portal B");
  withoutAccess = await createPerson(api, "Cliente E2E Portal Sem Acesso");
  const accountId = await baseAccountId(api);

  // A: parcelas mensais com a primeira vencida há 35 dias (atraso) e um pagamento confirmado.
  loanA = await createDraftLoan(api, clientA.id, brasiliaDate(-35));
  await activateLoan(api, loanA, accountId, brasiliaDate(-70));
  const payment = await registerPayment(api, {
    loanId: loanA.id,
    accountId,
    amountCents: paymentCents,
    method: "PIX",
    paidAt: brasiliaDate(0),
  });
  await confirmPayment(api, payment);

  // B: contrato em dia, para provar o isolamento entre clientes.
  loanB = await createDraftLoan(api, clientB.id, brasiliaDate(10));
  await activateLoan(api, loanB, accountId, brasiliaDate(-5));

  await setPortalAccess(api, clientA.id, true);
  await setPortalAccess(api, clientB.id, true);
  await api.dispose();
});

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  return errors;
}

async function enter(page: Page, cpfText: string): Promise<void> {
  await page.goto("/portal");
  await expect(page.getByText("Acompanhe seus empréstimos", { exact: true })).toBeVisible();
  await page.getByLabel("CPF").fill(cpfText);
  await page.getByRole("button", { name: "Ver meus contratos" }).click();
}

test("E15-F07A A1 (passos 1 a 4) and A3 (no CPF in the HTML or URL): enters with the CPF, sees only its own contract, opens it, is denied B's contract and leaves", async ({
  page,
}) => {
  const errors = watchConsole(page);

  // 1. entra com o CPF digitado com pontos e traço; só o contrato de A aparece, em atraso
  await enter(page, maskCpf(clientA.cpf));
  await expect(page).toHaveURL(/\/portal\/contratos$/);
  await expect(page.getByRole("heading", { level: 1, name: "Seus contratos" })).toBeVisible();
  await expect(page.getByText(`Contrato ${loanA.number}`)).toBeVisible();
  await expect(page.getByText("Em atraso")).toBeVisible();
  await expect(page.getByText(`Contrato ${loanB.number}`)).toHaveCount(0);
  await expectNoCpf(page, clientA.cpf);

  // 2. detalhe: próxima parcela, aviso de encargos, parcelas e o pagamento recebido
  await page.getByRole("link", { name: "Ver detalhes" }).click();
  await expect(page).toHaveURL(`/portal/contratos/${loanA.id}`);
  await expect(page.getByRole("heading", { level: 1, name: `Contrato ${loanA.number}` })).toBeVisible();
  const nextInstallment = page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText("Próxima parcela", { exact: true }) });
  await expect(nextInstallment).toHaveText(/^Próxima parcela\d{2}\/\d{2}\/\d{4}R\$\s[\d.]+,\d{2}$/);
  await expect(page.getByRole("note")).toHaveText(
    /^Você tem parcelas em atraso\. Os encargos de atraso somam R\$ [\d.]+,\d{2}\.$/,
  );
  await expect(page.getByRole("heading", { level: 2, name: "Parcelas" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Atrasada", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Pagamentos que recebemos" })).toBeVisible();
  const received = page.getByRole("region", { name: "Pagamentos que recebemos" });
  await expect(received.getByRole("cell", { name: "Pix", exact: true })).toBeVisible();
  await expect(received.getByRole("cell", { name: moneyBr(paymentCents), exact: true })).toBeVisible();
  await expectNoCpf(page, clientA.cpf);

  // 3. o contrato de B aberto pela URL, logado como A: a mesma tela de "não encontrado"
  await page.goto(`/portal/contratos/${loanB.id}`);
  await expect(page.getByText("Não encontramos este contrato.")).toBeVisible();
  await expect(page.getByText(`Contrato ${loanB.number}`)).toHaveCount(0);
  await expectNoCpf(page, clientA.cpf);

  // 4. "Sair" volta à entrada; voltar pelo histórico não reabre a lista
  await page.goto("/portal/contratos");
  await expect(page.getByRole("heading", { level: 1, name: "Seus contratos" })).toBeVisible();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByText("Acompanhe seus empréstimos", { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Seus contratos" })).toHaveCount(0);
  await page.goto("/portal/contratos");
  await expect(page).toHaveURL(/\/portal\?sessao=vencida$/);
  await expect(page.getByText("Por segurança, entre de novo com o seu CPF.")).toBeVisible();
  await expectNoCpf(page, clientA.cpf);
  expect(errors).toEqual([]);
});

test("E15-F07A A1 (passo 5) and A3: an unknown CPF and the CPF of a person without access show the same message", async ({
  page,
}) => {
  const errors = watchConsole(page);
  const unknownCpf = fakeCpf(Number(uniqueSeed()));

  await enter(page, unknownCpf);
  await expect(page.getByText(unauthorized)).toBeVisible();
  await expect(page).toHaveURL(/\/portal$/);
  await expectNoCpf(page, unknownCpf);

  await page.getByLabel("CPF").fill(withoutAccess.cpf);
  await page.getByRole("button", { name: "Ver meus contratos" }).click();
  await expect(page.getByText(unauthorized)).toBeVisible();
  await expect(page).toHaveURL(/\/portal$/);
  await expectNoCpf(page, withoutAccess.cpf);
  expect(errors).toEqual([]);
});

test("E15-F07A A1 (passo 6, CA-09b): the 11th attempt from the same IP in a minute is refused with the many-attempts message", async () => {
  // O IP vem de X-Forwarded-For, que a API só aceita de conexões do loopback (E14 D7): este IP é só deste teste.
  const ip = `10.${String(Number(uniqueSeed()) % 250)}.${String(Math.floor(Date.now() / 1000) % 250)}.7`;
  const api = await newApiContext();
  try {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await api.post(`${apiBase}/portal/session`, {
        headers: { "x-forwarded-for": ip },
        data: { cpf: fakeCpf(Number(uniqueSeed())) },
      });
      expect(response.status(), `tentativa ${String(attempt)}`).toBe(401);
    }
    const refused = await api.post(`${apiBase}/portal/session`, {
      headers: { "x-forwarded-for": ip },
      data: { cpf: fakeCpf(Number(uniqueSeed())) },
    });
    expect(refused.status()).toBe(429);
    expect(Number(refused.headers()["retry-after"])).toBeGreaterThan(0);
    expect(await refused.text()).toContain("Muitas tentativas. Aguarde um minuto.");
    // outro IP não é afetado
    const other = await api.post(`${apiBase}/portal/session`, {
      headers: { "x-forwarded-for": "10.0.0.1" },
      data: { cpf: fakeCpf(Number(uniqueSeed())) },
    });
    expect(other.status()).toBe(401);
  } finally {
    await api.dispose();
  }
});

test("E15-F07A A2: this file uses no fixed wait and builds its own data through the API", () => {
  const source = readFileSync("e2e/portal.e2e.ts", "utf8");
  const fixedWait = new RegExp(["wait", "ForTimeout"].join("")); // montado aqui para o teste não casar com ele mesmo
  expect(source).not.toMatch(fixedWait);
  expect(source).toContain("createPerson(");
  expect(source).toContain("setPortalAccess(");
});

test("E15-F07A A4: runs without any admin login (the portal access is set through the API without a session)", async () => {
  const api = await newApiContext(); // sem cookie de sessão
  try {
    await setPortalAccess(api, clientB.id, true); // mesmo assim a API (auth desligada) aceita
  } finally {
    await api.dispose();
  }
});
