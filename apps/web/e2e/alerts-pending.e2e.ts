import { expect, test, type Page } from "@playwright/test";
import { createPerson, newApiContext, type E2ePerson } from "./support/people";
import {
  activateLoan,
  baseAccountId,
  brasiliaDate,
  createDraftLoan,
  dashboardToday,
  moneyBr,
  registerPayment,
  rejectPayment,
  type E2ePayment,
} from "./support/loans-api";

// E13-T13: bloco "Pagamentos pendentes de conferência" de /alertas (RF-20, RF-50) contra a API e o Postgres reais.
// O pagamento é registrado e confirmado pela API da E11 (POST /payments, POST /payments/{id}/confirm).
test.setTimeout(120_000); // o `next dev` compila cada rota na primeira visita

const apiURL = "http://127.0.0.1:3101/api/v1"; // a API do e2e (playwright.config.ts)

const dateBrOf = (iso: string): string => iso.split("-").reverse().join("/");
const pendingTitle = (page: Page) =>
  page.getByRole("region", { name: /^Pagamentos pendentes de conferência/ }).getByRole("heading", { level: 2 });
const paymentCents = 10_000;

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

/** "R$ 1.234,56" para centavos. */
function reaisToCents(text: string): number {
  return Number(text.replace(/\D/g, ""));
}

async function createActiveLoan(
  page: Page,
  personName: string,
  firstDueDate: string,
): Promise<{ id: string; number: string }> {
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
  const number = /\d{4}-\d+/.exec((await heading.textContent()) ?? "")?.[0] ?? "";
  expect(number).not.toBe("");
  const id = /[0-9a-f-]{36}$/.exec(new URL(page.url()).pathname)?.[0] ?? "";
  await page.getByLabel("Data do desembolso").fill(brasiliaDate(-30));
  await page.getByLabel("Conta de desembolso").selectOption({ label: "Conta principal" });
  await page.getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(page.getByText(/· Ativo/)).toBeVisible();
  return { id, number };
}

test("E13-F03C A1, A7, A6 (E13-F04B A1 to A5): lists a registered payment in the pending review block, links to the contract and drops it once confirmed", async ({
  page,
  request,
}) => {
  const errors = watchConsole(page);
  const loan = await createActiveLoan(page, client.fullName, brasiliaDate(0));
  const accountId = await baseAccountId(request);

  const registered = await request.post(`${apiURL}/payments`, {
    data: {
      loanId: loan.id,
      accountId,
      paidAt: brasiliaDate(0),
      amountCents: paymentCents,
      method: "PIX",
    },
  });
  expect(registered.status()).toBe(201);
  const payment = (await registered.json()) as { id: string; version: number; status: string };
  expect(payment.status).toBe("PENDING_REVIEW");

  const pendingRow = () =>
    page
      .getByRole("region", { name: /^Pagamentos pendentes de conferência/ })
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name: loan.number, exact: true }) });
  const installmentRow = () =>
    page
      .getByRole("region", { name: /^Vencendo hoje/ })
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name: loan.number, exact: true }) });

  await page.goto("/alertas");
  await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
  await expect(pendingRow()).toHaveCount(1);
  await expect(pendingRow()).toContainText(client.fullName);
  await expect(pendingRow()).toContainText("R$ 100,00");
  await expect(pendingRow()).toContainText(dateBrOf(brasiliaDate(0))); // data do pagamento e de "Registrado em"
  await expect(pendingRow()).toContainText("PIX");
  await expect(pendingRow().getByText("Contrato em rascunho")).toHaveCount(0); // A4: ACTIVE não tem selo
  await expect(page.getByRole("region", { name: /^Pagamentos pendentes de conferência/ })).toContainText(
    "Registrado em",
  );
  await expect(pendingTitle(page)).toHaveText(/^Pagamentos pendentes de conferência \(\d+\) · R\$ [\d.]+,\d{2}$/);
  // o pagamento pendente ainda não abate a parcela
  const openBefore = reaisToCents(await installmentRow().getByRole("cell").nth(4).innerText());
  expect(openBefore).toBeGreaterThan(paymentCents);

  await pendingRow().getByRole("link", { name: loan.number, exact: true }).click();
  await expect(page).toHaveURL(`/emprestimos/${loan.id}`);

  const confirmed = await request.post(`${apiURL}/payments/${payment.id}/confirm`, {
    headers: { "If-Match": String(payment.version) },
    data: {},
  });
  expect(confirmed.status()).toBe(200);
  expect(((await confirmed.json()) as { status: string }).status).toBe("CONFIRMED");

  await page.goto("/alertas");
  await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
  await expect(installmentRow()).toHaveCount(1);
  await expect(pendingRow()).toHaveCount(0);
  const openAfter = reaisToCents(await installmentRow().getByRole("cell").nth(4).innerText());
  expect(openAfter).toBe(openBefore - paymentCents);
  expect(errors).toEqual([]);
});

/** Linhas do bloco de pendentes que pertencem ao contrato de número `number`. */
const pendingRowsOf = (page: Page, number: string) =>
  page
    .getByRole("region", { name: /^Pagamentos pendentes de conferência/ })
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: number, exact: true }) });

/** Rejeita os pagamentos criados pelo teste, para o bloco voltar ao que era. */
async function cleanUp(payments: readonly E2ePayment[]): Promise<void> {
  const api = await newApiContext();
  for (const payment of payments) await rejectPayment(api, payment);
  await api.dispose();
}

test("E13-F03C A2: the title carries the count and the total of the response, not the number of rows on screen", async ({
  page,
}) => {
  const errors = watchConsole(page);
  const api = await newApiContext();
  const created: E2ePayment[] = [];
  try {
    const loan = await createDraftLoan(api, client.id, brasiliaDate(0));
    await activateLoan(api, loan, await baseAccountId(api), brasiliaDate(-30));
    const accountId = await baseAccountId(api);
    for (const amountCents of [1_234, 5_678]) {
      created.push(
        await registerPayment(api, { loanId: loan.id, accountId, amountCents, method: "PIX", paidAt: brasiliaDate(0) }),
      );
    }
    await expect
      .poll(
        async () => {
          const before = (await dashboardToday(api)).pendingReview;
          await page.goto("/alertas");
          const title = (await pendingTitle(page).textContent()) ?? "";
          const after = (await dashboardToday(api)).pendingReview;
          if (before.count !== after.count || before.totalCents !== after.totalCents) return "mudou durante a leitura";
          return title ===
            `Pagamentos pendentes de conferência (${String(before.count)}) · ${moneyBr(before.totalCents)}`
            ? "ok"
            : title;
        },
        { timeout: 30_000, intervals: [500] },
      )
      .toBe("ok");
    expect((await dashboardToday(api)).pendingReview.count).toBeGreaterThanOrEqual(2);
  } finally {
    await api.dispose();
    await cleanUp(created);
  }
  expect(errors).toEqual([]);
});

test("E13-F03C A3: without pending payments the block shows (0), R$ 0,00 and the empty text", async ({ page }) => {
  const errors = watchConsole(page);
  // Banco compartilhado: com pendentes de outra origem o vazio não se aplica, e então o texto vazio não pode aparecer.
  await expect
    .poll(
      async () => {
        const api = await newApiContext();
        const before = (await dashboardToday(api)).pendingReview;
        await page.goto("/alertas");
        await expect(pendingTitle(page)).toBeVisible();
        const title = (await pendingTitle(page).textContent()) ?? "";
        const emptyTexts = await page.getByText("Nenhum pagamento aguardando conferência.").count();
        const after = (await dashboardToday(api)).pendingReview;
        await api.dispose();
        if (before.count !== after.count) return "mudou durante a leitura";
        if (before.count === 0) {
          return title === "Pagamentos pendentes de conferência (0) · R$ 0,00" && emptyTexts === 1 ? "ok" : title;
        }
        return emptyTexts === 0 ? "ok" : "texto vazio com pendentes";
      },
      { timeout: 30_000, intervals: [500] },
    )
    .toBe("ok");
  expect(errors).toEqual([]);
});

test("E13-F03C A4: a pending payment of a DRAFT contract shows the badge, an ACTIVE one does not", async ({ page }) => {
  const errors = watchConsole(page);
  const api = await newApiContext();
  const created: E2ePayment[] = [];
  try {
    const accountId = await baseAccountId(api);
    const draft = await createDraftLoan(api, client.id, brasiliaDate(10));
    const active = await createDraftLoan(api, client.id, brasiliaDate(10));
    await activateLoan(api, active, accountId, brasiliaDate(-5));
    for (const loan of [draft, active]) {
      created.push(
        await registerPayment(api, {
          loanId: loan.id,
          accountId,
          amountCents: 2_500,
          method: "PIX",
          paidAt: brasiliaDate(0),
        }),
      );
    }
    await page.goto("/alertas");
    await expect(pendingRowsOf(page, draft.number)).toHaveCount(1);
    await expect(pendingRowsOf(page, draft.number)).toContainText("Contrato em rascunho");
    await expect(pendingRowsOf(page, active.number)).toHaveCount(1);
    await expect(pendingRowsOf(page, active.number)).not.toContainText("Contrato em rascunho");
  } finally {
    await api.dispose();
    await cleanUp(created);
  }
  expect(errors).toEqual([]);
});

test("E13-F03C A5: shows the label of each payment method", async ({ page }) => {
  const errors = watchConsole(page);
  const api = await newApiContext();
  const created: E2ePayment[] = [];
  try {
    const accountId = await baseAccountId(api);
    const loan = await createDraftLoan(api, client.id, brasiliaDate(10));
    await activateLoan(api, loan, accountId, brasiliaDate(-5));
    const methods = [
      { method: "PIX", amountCents: 1_111, label: "PIX" },
      { method: "BOLETO", amountCents: 2_222, label: "Boleto" },
      { method: "CASH", amountCents: 3_333, label: "Espécie" },
      { method: "BANK_TRANSFER", amountCents: 4_444, label: "Transferência" },
    ] as const;
    for (const { method, amountCents } of methods) {
      created.push(
        await registerPayment(api, { loanId: loan.id, accountId, amountCents, method, paidAt: brasiliaDate(0) }),
      );
    }
    await page.goto("/alertas");
    for (const { amountCents, label } of methods) {
      const row = pendingRowsOf(page, loan.number).filter({ hasText: moneyBr(amountCents) });
      await expect(row).toHaveCount(1);
      await expect(row.getByRole("cell").nth(4)).toHaveText(label);
    }
  } finally {
    await api.dispose();
    await cleanUp(created);
  }
  expect(errors).toEqual([]);
});

test("E13-F03C A6: several pending payments follow the order of the API, oldest first", async ({ page }) => {
  const errors = watchConsole(page);
  const api = await newApiContext();
  const created: E2ePayment[] = [];
  try {
    const accountId = await baseAccountId(api);
    const loans = [];
    for (const amountCents of [1_001, 2_002, 3_003]) {
      const loan = await createDraftLoan(api, client.id, brasiliaDate(10));
      await activateLoan(api, loan, accountId, brasiliaDate(-5));
      created.push(
        await registerPayment(api, { loanId: loan.id, accountId, amountCents, method: "PIX", paidAt: brasiliaDate(0) }),
      );
      loans.push(loan);
    }
    await page.goto("/alertas");
    const links = await page
      .getByRole("region", { name: /^Pagamentos pendentes de conferência/ })
      .getByRole("row")
      .getByRole("link")
      .allInnerTexts();
    const positions = loans.map((loan) => links.indexOf(loan.number));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b)); // do mais antigo ao mais novo
    await pendingRowsOf(page, loans[0]?.number ?? "")
      .getByRole("link")
      .click();
    await expect(page).toHaveURL(`/emprestimos/${loans[0]?.id ?? ""}`);
  } finally {
    await api.dispose();
    await cleanUp(created);
  }
  expect(errors).toEqual([]);
});

test("E13-F03C A7: a confirmed payment leaves the block and the title shrinks", async ({ page }) => {
  const errors = watchConsole(page);
  const api = await newApiContext();
  try {
    const accountId = await baseAccountId(api);
    const loan = await createDraftLoan(api, client.id, brasiliaDate(10));
    await activateLoan(api, loan, accountId, brasiliaDate(-5));
    const payment = await registerPayment(api, {
      loanId: loan.id,
      accountId,
      amountCents: 4_321,
      method: "PIX",
      paidAt: brasiliaDate(0),
    });
    await page.goto("/alertas");
    await expect(pendingRowsOf(page, loan.number)).toHaveCount(1);
    const countBefore = (await dashboardToday(api)).pendingReview.count;
    const confirmed = await api.post(`${apiURL}/payments/${payment.id}/confirm`, {
      headers: { "If-Match": String(payment.version) },
      data: {},
    });
    expect(confirmed.status()).toBe(200);
    await page.reload();
    await expect(pendingRowsOf(page, loan.number)).toHaveCount(0);
    const countAfter = (await dashboardToday(api)).pendingReview.count;
    expect(countAfter).toBeLessThan(countBefore);
    await expect(pendingTitle(page)).toContainText(`(${String(countAfter)})`);
  } finally {
    await api.dispose();
  }
  expect(errors).toEqual([]);
});

test("E13-F03C A8 (C9): with 201 pending payments the block warns about the 200 oldest, and the warning goes away after cleanup", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = watchConsole(page);
  const api = await newApiContext();
  const created: E2ePayment[] = [];
  try {
    const accountId = await baseAccountId(api);
    const loan = await createDraftLoan(api, client.id, brasiliaDate(10));
    await activateLoan(api, loan, accountId, brasiliaDate(-5));
    // Garante mais de 200 pendentes no total (contando os de outra origem), em requisições seguidas pela API.
    const existing = (await dashboardToday(api)).pendingReview.count;
    for (let index = existing; index < 201; index += 1) {
      created.push(
        await registerPayment(api, {
          loanId: loan.id,
          accountId,
          amountCents: 100,
          method: "PIX",
          paidAt: brasiliaDate(0),
        }),
      );
    }
    const { pendingReview } = await dashboardToday(api);
    expect(pendingReview.count).toBeGreaterThan(200);
    expect(pendingReview.items).toHaveLength(200);
    await page.goto("/alertas");
    await expect(page.getByText(`Mostrando os 200 mais antigos de ${String(pendingReview.count)}`)).toBeVisible();
    await expect(pendingTitle(page)).toContainText(`(${String(pendingReview.count)})`);
  } finally {
    await cleanUp(created);
  }
  const { pendingReview: after } = await dashboardToday(api);
  await api.dispose();
  if (after.count <= 200) {
    await page.goto("/alertas");
    await expect(pendingTitle(page)).toContainText(`(${String(after.count)})`);
    await expect(page.getByText(/^Mostrando os 200 mais antigos/)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
