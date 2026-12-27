import { expect, test, type Page } from "@playwright/test";
import { createPerson, newApiContext, type E2ePerson } from "./support/people";
import { toBrDate } from "./support/dates";

// E10-T18: ciclo de vida do contrato contra a API e o Postgres reais (pessoa criada pela API e conta base).
test.setTimeout(90_000); // o `next dev` compila cada rota na primeira visita
// Cada teste cria os próprios contratos; o banco só cresce, então nada aqui depende de contagem global.

// Pessoa própria criada pela API (nome e CPF únicos), sem depender do seed do banco de dev.
let client: E2ePerson;

test.beforeAll(async () => {
  const api = await newApiContext();
  client = await createPerson(api, "Cliente E2E Contratos");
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

/** Cria um DRAFT de 6 parcelas mensais para a pessoa informada e fica no detalhe. */
async function createDraft(page: Page, personName: string, firstDueDate = "2099-12-14"): Promise<string> {
  await page.goto("/emprestimos/novo");
  await expect(page.getByRole("heading", { level: 1, name: "Novo contrato" })).toBeVisible();
  const clientInput = page.getByRole("combobox", { name: "Cliente" });
  await clientInput.click();
  await clientInput.fill(personName);
  await page.getByRole("option", { name: personName }).click();
  await page.getByLabel("Valor emprestado").fill("5.000,00");
  await page.getByLabel("Taxa ao mês (%)").fill("6,33");
  await page.getByLabel("Nº de parcelas").fill("6");
  await page.getByLabel("Periodicidade").selectOption("MONTHLY");
  await page.getByLabel("1º vencimento").fill(toBrDate(firstDueDate));
  await page.getByRole("button", { name: "Criar contrato" }).click();
  await expect(page).toHaveURL(/\/emprestimos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: /^Contrato \d{4}-\d+/ })).toBeVisible();
  await expect(page.getByText(/· Rascunho/)).toBeVisible();
  return new URL(page.url()).pathname;
}

async function activate(page: Page, disbursedAt?: string): Promise<void> {
  if (disbursedAt !== undefined) await page.getByLabel("Data do desembolso").fill(toBrDate(disbursedAt));
  await page.getByLabel("Conta de desembolso").selectOption({ label: "Conta principal" });
  await page.getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(page.getByText(/· Ativo/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Renovar" })).toBeVisible();
}

test("C1 (A1, A2): creates a DRAFT, edits it, activates it with the base account and shows 6 installments", async ({
  page,
}) => {
  const errors = watchConsole(page);
  const detail = await createDraft(page, client.fullName);
  await expect(page.getByText("R$ 5.000,00").first()).toBeVisible();

  // edição do rascunho (tela da E10-F12): o formulário abre preenchido e o detalhe mostra o valor novo
  await page.getByRole("link", { name: "Editar" }).click();
  await expect(page).toHaveURL(`${detail}/editar`);
  await expect(page.getByLabel("Valor emprestado")).toHaveValue("5.000,00");
  await page.getByLabel("Valor emprestado").fill("6.000,00");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).toHaveURL(detail);
  await expect(page.getByText(/· Rascunho/)).toBeVisible();
  await expect(page.getByText("R$ 6.000,00").first()).toBeVisible();

  await activate(page);
  // contrato ativo continua editável (ADR-0022)
  await expect(page.getByRole("link", { name: "Editar" })).toBeVisible();
  // cabeçalho + 6 parcelas
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(7);
  expect(errors).toEqual([]);
});

test("C2 (A1, A2): creates a DRAFT and cancels it", async ({ page }) => {
  const errors = watchConsole(page);
  await createDraft(page, client.fullName);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Cancelar contrato" }).click();
  await expect(page.getByText(/· Cancelado/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ativar", exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("C3 (A1, A2): writes off an ACTIVE loan with a reason and shows it as written off", async ({ page }) => {
  const errors = watchConsole(page);
  const detail = await createDraft(page, client.fullName);
  await activate(page);
  await page.getByRole("link", { name: "Baixar como perda" }).click();
  await expect(page).toHaveURL(`${detail}/baixa`);

  // motivo é obrigatório
  await page.getByRole("button", { name: "Baixar como perda" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page).toHaveURL(`${detail}/baixa`);

  await page.getByLabel("Motivo").fill("Cliente sem contato há meses");
  await page.getByRole("button", { name: "Baixar como perda" }).click();
  await expect(page).toHaveURL(detail);
  await expect(page.getByText(/· Baixado como perda/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Renovar" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("C4 (A1, A2): quotes the payoff and refuses to renew an ACTIVE loan with overdue interest, in pt-BR", async ({
  page,
}) => {
  const errors = watchConsole(page);
  // 1º vencimento no passado: as parcelas já nascem vencidas, com juros e encargos em aberto
  const detail = await createDraft(page, client.fullName, "2020-02-14");
  await activate(page, "2020-01-14");

  await page.getByRole("link", { name: "Cotação de quitação" }).click();
  await expect(page).toHaveURL(`${detail}/quitacao`);
  await expect(page.getByText("Total para quitar")).toBeVisible();
  await expect(page.getByText("Principal em aberto")).toBeVisible();
  await expect(page.getByText("Juros em aberto")).toBeVisible();
  await expect(page.getByText("Encargos por atraso")).toBeVisible();

  await page.goto(detail);
  await page.getByRole("link", { name: "Renovar" }).click();
  await expect(page).toHaveURL(`${detail}/renovar`);
  await expect(page.getByText("Novo principal")).toBeVisible();
  await page.getByLabel("1º vencimento").fill("14/12/2099");
  await page.getByRole("button", { name: "Renovar", exact: true }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Há juros ou encargos vencidos em aberto. Pague-os antes de renovar ou use a renegociação.",
  );
  // continua na tela de renovação e o contrato segue ativo
  await expect(page).toHaveURL(`${detail}/renovar`);
  await page.goto(detail);
  await expect(page.getByText(/· Ativo/)).toBeVisible();
  expect(errors).toEqual([]);
});
