import { expect, test, type Page } from "@playwright/test";
import { createPerson, newApiContext, type E2ePerson } from "./support/people";
import {
  activateLoan,
  baseAccountId,
  brasiliaDate,
  createDraftLoan,
  dashboardToday,
  moneyBr,
  type DashboardBlock,
} from "./support/loans-api";

// E13-T06: parâmetros padrão (RF-40, RF-41, CA-10) e alertas de parcelas (RF-50) contra a API e o Postgres reais.
// O bloco de pendentes de conferência fica para a E13-F04B. Datas sempre relativas a hoje em Brasília.
test.setTimeout(120_000); // o `next dev` compila cada rota na primeira visita

// Pessoa própria criada pela API (nome e CPF únicos), sem depender do seed do banco de dev.
let client: E2ePerson;

test.beforeAll(async () => {
  const api = await newApiContext();
  client = await createPerson(api, "Cliente E2E Alertas");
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

function dateBr(iso: string): string {
  return iso.split("-").reverse().join("/");
}

/** Cria um DRAFT de 3 parcelas mensais com os padrões pré-preenchidos; devolve o caminho e o número do contrato. */
async function createDraft(
  page: Page,
  personName: string,
  firstDueDate: string,
): Promise<{ path: string; number: string }> {
  await page.goto("/emprestimos/novo");
  await expect(page.getByRole("heading", { level: 1, name: "Novo contrato" })).toBeVisible();
  await page.getByLabel("Cliente").selectOption({ label: personName });
  await page.getByLabel("Valor emprestado").fill("3.000,00");
  await page.getByLabel("Taxa ao mês (%)").fill("6,33");
  await page.getByLabel("Nº de parcelas").fill("3");
  await page.getByLabel("Periodicidade").selectOption("MONTHLY");
  await page.getByLabel("1º vencimento").fill(firstDueDate);
  await page.getByRole("button", { name: "Criar contrato" }).click();
  await expect(page).toHaveURL(/\/emprestimos\/[0-9a-f-]{36}$/);
  const heading = page.getByRole("heading", { level: 1, name: /^Contrato \d{4}-\d+/ });
  await expect(heading).toBeVisible();
  const title = (await heading.textContent()) ?? "";
  const number = /\d{4}-\d+/.exec(title)?.[0] ?? "";
  expect(number).not.toBe("");
  return { path: new URL(page.url()).pathname, number };
}

/** Ativa o DRAFT aberto com a data de desembolso informada (a ativação exige 1º vencimento posterior a ela). */
async function activate(page: Page, disbursedAt: string): Promise<void> {
  await page.getByLabel("Data do desembolso").fill(disbursedAt);
  await page.getByLabel("Conta de desembolso").selectOption({ label: "Conta principal" });
  await page.getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(page.getByText(/· Ativo/)).toBeVisible();
}

async function readLateFee(page: Page): Promise<string> {
  await page.goto("/configuracoes");
  await expect(page.getByRole("heading", { level: 1, name: "Configurações" })).toBeVisible();
  const field = page.getByLabel("Multa por atraso (%)");
  await expect(field).toHaveValue(/^[\d.]+,\d{2}$/); // o valor só aparece com o formulário hidratado
  return field.inputValue();
}

async function saveLateFee(page: Page, value: string): Promise<void> {
  await page.goto("/configuracoes");
  const field = page.getByLabel("Multa por atraso (%)");
  await expect(field).toHaveValue(/^[\d.]+,\d{2}$/); // espera hidratar antes de digitar
  await field.fill(value);
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Parâmetros atualizados.");
}

/** Valor diferente do atual, para a mudança ser sempre real. */
function otherFee(current: string): string {
  return current === "7,77" ? "7,78" : "7,77";
}

test("E13-F03A A6: opens with the current values in the table format and the fixed notice", async ({ page }) => {
  const errors = watchConsole(page);
  const original = await readLateFee(page);
  expect(original).toMatch(/^[\d.]+,\d{2}$/);
  await expect(page.getByLabel("Juros de mora (% ao mês)")).toHaveValue(/^[\d.]+,\d{2}$/);
  await expect(page.getByLabel("Carência (dias)")).toHaveValue(/^\d+$/);
  await expect(page.getByLabel("Taxa de juros sugerida (% ao mês)")).toHaveValue(/^[\d.]+,\d{2}$/);
  await expect(page.getByLabel("Passo de arredondamento (R$)")).toHaveValue(/^[\d.]+,\d{2}$/);
  await expect(
    page.getByText(
      "A mudança vale só para contratos criados daqui em diante; os contratos existentes mantêm os seus parâmetros.",
    ),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("E13-F03A A7: saves a new late fee and keeps it after reload", async ({ page }) => {
  const errors = watchConsole(page);
  const original = await readLateFee(page);
  const changed = otherFee(original);
  try {
    await saveLateFee(page, changed);
    await page.reload();
    await expect(page.getByLabel("Multa por atraso (%)")).toHaveValue(changed);
  } finally {
    await saveLateFee(page, original); // deixa os parâmetros como encontrou
  }
  await page.reload();
  await expect(page.getByLabel("Multa por atraso (%)")).toHaveValue(original);
  expect(errors).toEqual([]);
});

test("E13-F03A A9: the Configurações menu item leads to /configuracoes and marks the active route", async ({
  page,
}) => {
  const errors = watchConsole(page);
  await page.goto("/alertas");
  await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
  const item = page.getByRole("link", { name: "Configurações", exact: true });
  await expect(item).not.toHaveAttribute("aria-current", "page");
  await item.click();
  await expect(page).toHaveURL(/\/configuracoes$/);
  await expect(page.getByRole("heading", { level: 1, name: "Configurações" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Configurações", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Alertas", exact: true })).not.toHaveAttribute("aria-current", "page");
  expect(errors).toEqual([]);
});

test("E13-F03A A8 (E13-F04A A3, CA-10): a contract created before the change keeps the old late fee, one created after gets the new one", async ({
  page,
}) => {
  const errors = watchConsole(page);
  const original = await readLateFee(page);
  const changed = otherFee(original);
  const before = await createDraft(page, client.fullName, "2099-12-14");
  try {
    await saveLateFee(page, changed);
    await page.goto("/emprestimos/novo");
    await expect(page.getByLabel("Multa (%)")).toHaveValue(changed); // RF-41: o novo padrão pré-preenche
    const after = await createDraft(page, client.fullName, "2099-12-14");

    await page.goto(`${before.path}/editar`);
    await expect(page.getByLabel("Multa (%)")).toHaveValue(original);
    await page.goto(`${after.path}/editar`);
    await expect(page.getByLabel("Multa (%)")).toHaveValue(changed);
  } finally {
    await saveLateFee(page, original);
  }
  expect(errors).toEqual([]);
});

test("E13-F03B A3, A4, A6 (E13-F04A A4, A5, A6): lists installments due today, this week and overdue in their blocks, linking to the contract", async ({
  page,
}) => {
  const errors = watchConsole(page);
  const dueToday = brasiliaDate(0);
  const dueWeek = brasiliaDate(3);
  const dueLate = brasiliaDate(-5);

  const today = await createDraft(page, client.fullName, dueToday);
  await activate(page, brasiliaDate(-30));
  const week = await createDraft(page, client.fullName, dueWeek);
  await activate(page, brasiliaDate(-1));
  const late = await createDraft(page, client.fullName, dueLate);
  await activate(page, brasiliaDate(-40));

  await page.goto("/alertas");
  await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
  const rowOf = (block: RegExp, number: string) =>
    page
      .getByRole("region", { name: block })
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name: number, exact: true }) });

  const todayRow = rowOf(/^Vencendo hoje/, today.number);
  await expect(todayRow).toHaveCount(1);
  await expect(todayRow).toContainText(client.fullName);
  await expect(todayRow).toContainText(dateBr(dueToday));

  const weekRow = rowOf(/^Vencendo na semana/, week.number);
  await expect(weekRow).toHaveCount(1);
  await expect(weekRow).toContainText(client.fullName);
  await expect(weekRow).toContainText(dateBr(dueWeek));

  const lateRow = rowOf(/^Atrasadas/, late.number);
  await expect(lateRow).toHaveCount(1);
  await expect(lateRow).toContainText(client.fullName);
  await expect(lateRow).toContainText(dateBr(dueLate));
  await expect(lateRow).toContainText("5 dias de atraso");
  const charges = lateRow.getByRole("cell").nth(6); // Encargos: multa + mora, maiores que zero
  await expect(charges).toHaveText(/^R\$ [\d.]+,\d{2}$/);
  await expect(charges).not.toHaveText("R$ 0,00");

  // a linha leva ao contrato
  await lateRow.getByRole("link", { name: late.number, exact: true }).click();
  await expect(page).toHaveURL(late.path);
  await page.goto("/alertas");
  await todayRow.getByRole("link", { name: today.number, exact: true }).click();
  await expect(page).toHaveURL(today.path);
  expect(errors).toEqual([]);
});

const blockTitles = {
  dueToday: "Vencendo hoje",
  dueThisWeek: "Vencendo na semana",
  overdue: "Atrasadas",
} as const;
const blockEmptyText = {
  dueToday: "Nenhuma parcela vencendo hoje.",
  dueThisWeek: "Nenhuma parcela vencendo na semana.",
  overdue: "Nenhuma parcela atrasada.",
} as const;
type BlockKey = keyof typeof blockTitles;
const blockKeys: readonly BlockKey[] = ["dueToday", "dueThisWeek", "overdue"];

/** Um contrato ativo com a primeira parcela vencendo em `dueOffset` dias (a API cria; o e2e só olha a tela). */
async function seedLoanDueIn(dueOffset: number, disbursedOffset: number): Promise<void> {
  const api = await newApiContext();
  const loan = await createDraftLoan(api, client.id, brasiliaDate(dueOffset));
  await activateLoan(api, loan, await baseAccountId(api), brasiliaDate(disbursedOffset));
  await api.dispose();
}

test("E13-F03B A1: shows the title, the reference date and the three blocks in order", async ({ page }) => {
  const errors = watchConsole(page);
  await seedLoanDueIn(0, -30);
  await seedLoanDueIn(3, -1);
  await seedLoanDueIn(-5, -40);
  await page.goto("/alertas");
  await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
  await expect(page.getByText(`Parcelas em ${dateBr(brasiliaDate(0))} (hoje em Brasília)`)).toBeVisible();
  const titles = await page.getByRole("heading", { level: 2 }).allInnerTexts();
  expect(titles.map((title) => title.replace(/ \(\d+\) · .*$/, ""))).toEqual([
    "Vencendo hoje",
    "Vencendo na semana",
    "Atrasadas",
    "Pagamentos pendentes de conferência",
  ]);
  expect(errors).toEqual([]);
});

test("E13-F03B A2: each block title carries the count and the total of the response, and the rows are its items", async ({
  page,
}) => {
  const errors = watchConsole(page);
  await seedLoanDueIn(0, -30);
  const api = await newApiContext();
  try {
    // O banco de dev é compartilhado: lê a API antes e depois de carregar a tela e só compara se nada mudou no meio.
    await expect
      .poll(
        async () => {
          const before = await dashboardToday(api);
          await page.goto("/alertas");
          await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
          const shown: string[] = [];
          const expected: string[] = [];
          for (const key of blockKeys) {
            const block: DashboardBlock = before[key];
            const region = page.getByRole("region", { name: new RegExp(`^${blockTitles[key]}`) });
            const title = (await region.getByRole("heading", { level: 2 }).textContent()) ?? "";
            const rows = await region.getByRole("row").count();
            shown.push(`${title}|${String(rows - 1)}`); // menos o cabeçalho
            expected.push(
              `${blockTitles[key]} (${String(block.count)}) · ${moneyBr(block.totalCents)}|${String(block.items.length)}`,
            );
          }
          const after = await dashboardToday(api);
          if (JSON.stringify(after) !== JSON.stringify(before)) return "mudou durante a leitura";
          return shown.join("\n") === expected.join("\n") ? "ok" : `${shown.join("\n")}\n!=\n${expected.join("\n")}`;
        },
        { timeout: 30_000, intervals: [500] },
      )
      .toBe("ok");
  } finally {
    await api.dispose();
  }
  expect(errors).toEqual([]);
});

test("E13-F03B A5: an empty block shows its empty text and a block with items does not", async ({ page }) => {
  const errors = watchConsole(page);
  await expect
    .poll(
      async () => {
        const api = await newApiContext();
        const before = await dashboardToday(api);
        await page.goto("/alertas");
        await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
        const shown: string[] = [];
        const expected: string[] = [];
        for (const key of blockKeys) {
          const region = page.getByRole("region", { name: new RegExp(`^${blockTitles[key]}`) });
          shown.push(String(await region.getByText(blockEmptyText[key]).count()));
          expected.push(before[key].count === 0 ? "1" : "0");
        }
        const after = await dashboardToday(api);
        await api.dispose();
        if (JSON.stringify(after) !== JSON.stringify(before)) return "mudou durante a leitura";
        return shown.join() === expected.join() ? "ok" : `${shown.join()} != ${expected.join()}`;
      },
      { timeout: 30_000, intervals: [500] },
    )
    .toBe("ok");
  expect(errors).toEqual([]);
});

test("E13-F03B A7: the Alertas menu item is marked as the active route and the console stays clean", async ({
  page,
}) => {
  const errors = watchConsole(page);
  await page.goto("/alertas");
  await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Alertas", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Configurações", exact: true })).not.toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(errors).toEqual([]);
});
