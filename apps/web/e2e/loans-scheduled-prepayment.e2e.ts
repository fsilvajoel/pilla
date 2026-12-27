import { expect, test, type Page } from "@playwright/test";
import { createPerson, newApiContext, type E2ePerson } from "./support/people";
import { toBrDate } from "./support/dates";

// E10-T18: ciclo de vida do contrato com reforço programado contra a API e o Postgres reais.
test.setTimeout(90_000); // o `next dev` compila cada rota na primeira visita

// Pessoa própria criada pela API (nome e CPF únicos), sem depender do seed do banco de dev.
let client: E2ePerson;

test.beforeAll(async () => {
  const api = await newApiContext();
  client = await createPerson(api, "Cliente E2E Reforço Programado");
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

/** Cria um DRAFT com modalidade "Parcelado com reforços programados" (A cada N meses) e fica no detalhe. */
async function createScheduledPrepaymentDraft(
  page: Page,
  personName: string,
  firstDueDate = "2099-12-14",
): Promise<string> {
  await page.goto("/emprestimos/novo");
  await expect(page.getByRole("heading", { level: 1, name: "Novo contrato" })).toBeVisible();

  // O campo "Cliente" é um combobox (input com role="combobox"), não um <select> nativo.
  // Precisa digitar o nome e clicar na opção da lista.
  const clientInput = page.getByRole("combobox", { name: "Cliente" });
  await clientInput.click();
  await clientInput.fill(personName);
  await page.getByRole("option", { name: personName }).click();

  await page.getByLabel("Valor emprestado").fill("10.000,00");

  // Seleciona a modalidade "Parcelado com reforços programados"
  await page.getByLabel("Modalidade").selectOption("INSTALLMENT_SCHEDULED_PREPAYMENT");

  // Preenche os campos específicos do reforço programado (aparecem quando a modalidade é selecionada)
  await page.getByLabel("Parcela fixa (R$)").fill("2.000,00");
  await page.getByLabel("Nº de parcelas").fill("6");
  await page.getByLabel("Valor do reforço programado (R$)").fill("1.330,00");
  await page.getByLabel("A cada N meses").fill("2");

  await page.getByLabel("Periodicidade").selectOption("MONTHLY");
  // O campo de data espera formato brasileiro DD/MM/AAAA
  const firstDueDateBr = firstDueDate.split("-").reverse().join("/");
  await page.getByLabel("1º vencimento").fill(firstDueDateBr);

  await page.getByRole("button", { name: "Criar contrato" }).click();
  // Aguarda navegação ou erro de validação
  await expect(page)
    .toHaveURL(/\/emprestimos\/[0-9a-f-]{36}$/, { timeout: 10_000 })
    .catch(async () => {
      // Se falhar, verifica se há erro de validação
      const alert = page.getByRole("alert").first();
      if (await alert.isVisible({ timeout: 1000 })) {
        const text = await alert.textContent();
        throw new Error(`Erro de validação: ${text ?? ""}`);
      }
      throw new Error("Formulário não foi submetido - permaneceu em /emprestimos/novo");
    });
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

test("C1: creates a scheduled prepayment DRAFT, checks preview (equivalent rate 9.98% a.m., total R$ 15.990,00), activates and verifies installments with reinforcement column", async ({
  page,
}) => {
  const errors = watchConsole(page);

  // 1. Cria o contrato em rascunho com os valores do caso de referência (PRD-005 §1 / RFC-009 §3.3)
  await createScheduledPrepaymentDraft(page, client.fullName);

  // 2. Confere a prévia no rascunho (RFC-008): taxa equivalente 9,98% a.m. simples e total R$ 15.990,00
  // A prévia fica na seção "Prévia do contrato" (role="region")
  const preview = page.getByRole("region", { name: "Prévia do contrato" });
  await expect(preview.getByText("Taxa equivalente (somente leitura)")).toBeVisible();
  await expect(preview.getByText("9,98% a.m.")).toBeVisible();
  await expect(preview.getByText("Total a receber")).toBeVisible();
  // O total a receber é o <dd> logo após o <dt> "Total a receber"
  await expect(preview.getByText("Total a receber").locator("..").getByText("R$ 15.990,00")).toBeVisible();
  await expect(page.getByText("R$ 10.000,00").first()).toBeVisible(); // Valor emprestado

  // 3. Ativa o contrato
  await activate(page);

  // 4. Após ativar, a tabela de parcelas mostra 7 colunas (incluindo Reforço) e 7 linhas (cabeçalho + 6 parcelas)
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(7);

  // Verifica a coluna Reforço no cabeçalho
  await expect(table.getByRole("columnheader", { name: "Reforço" })).toBeVisible();

  // Verifica as parcelas: meses 1, 3, 5 = R$ 2.000,00 (sem reforço); meses 2, 4, 6 = R$ 3.330,00 (com reforço de R$ 1.330,00)
  // Colunas da tabela para reforço programado: Nº(0), Vencimento(1), Parcela/Total(2), Reforço(3), Pago(4), Em aberto(5), ...
  const rows = table.getByRole("row");
  // Linha 0 = cabeçalho, parcelas começam em index 1
  // Mês 1 (sem reforço): Parcela=2.000,00, Reforço=—
  await expect(rows.nth(1).getByRole("cell").nth(2)).toHaveText("2.000,00"); // Parcela mês 1
  await expect(rows.nth(1).getByRole("cell").nth(3)).toHaveText("—"); // Reforço mês 1

  // Mês 2 (com reforço): Parcela=3.330,00, Reforço=1.330,00
  await expect(rows.nth(2).getByRole("cell").nth(2)).toHaveText("3.330,00"); // Parcela mês 2 (fixa + reforço)
  await expect(rows.nth(2).getByRole("cell").nth(3)).toHaveText("1.330,00"); // Reforço mês 2

  // Mês 3 (sem reforço): Parcela=2.000,00, Reforço=—
  await expect(rows.nth(3).getByRole("cell").nth(2)).toHaveText("2.000,00"); // Parcela mês 3
  await expect(rows.nth(3).getByRole("cell").nth(3)).toHaveText("—"); // Reforço mês 3

  // Mês 4 (com reforço): Parcela=3.330,00, Reforço=1.330,00
  await expect(rows.nth(4).getByRole("cell").nth(2)).toHaveText("3.330,00"); // Parcela mês 4
  await expect(rows.nth(4).getByRole("cell").nth(3)).toHaveText("1.330,00"); // Reforço mês 4

  // Mês 5 (sem reforço): Parcela=2.000,00, Reforço=—
  await expect(rows.nth(5).getByRole("cell").nth(2)).toHaveText("2.000,00"); // Parcela mês 5
  await expect(rows.nth(5).getByRole("cell").nth(3)).toHaveText("—"); // Reforço mês 5

  // Mês 6 (com reforço): Parcela=3.330,00, Reforço=1.330,00
  await expect(rows.nth(6).getByRole("cell").nth(2)).toHaveText("3.330,00"); // Parcela mês 6
  await expect(rows.nth(6).getByRole("cell").nth(3)).toHaveText("1.330,00"); // Reforço mês 6

  expect(errors).toEqual([]);
});
