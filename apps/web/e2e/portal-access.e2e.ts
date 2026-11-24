import { expect, test, type Page } from "@playwright/test";
import { AUTH_STATE_PATH } from "./global-setup.config";
import { createPerson, newApiContext } from "./support/people";
import { portalAuditActions } from "./support/portal";

// E15-F07B: o ADMIN liga e desliga o acesso ao portal na ficha (RF-60) e o cliente sente na hora. Só roda com a
// autenticação LIGADA (PILLA_E2E_AUTH=1, `pnpm e2e:auth`): o ADMIN entra pela sessão salva do globalSetup (nenhum login
// novo, por causa do limite de 5 por minuto) e as chamadas diretas à API levam o mesmo cookie. O cliente usa outro
// contexto do navegador, sem sessão do ADMIN. Dados próprios, criados pela API.
test.setTimeout(120_000); // o `next dev` compila cada rota na primeira visita
test.use({ storageState: AUTH_STATE_PATH });

const unauthorized =
  "Não foi possível entrar com este CPF. Se você acha que deveria ter acesso, fale com quem fez o seu empréstimo.";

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

async function clientEnters(client: Page, cpf: string): Promise<void> {
  await client.goto("/portal");
  await expect(client.getByText("Acompanhe seus empréstimos", { exact: true })).toBeVisible();
  await client.getByLabel("CPF").fill(cpf);
  await client.getByRole("button", { name: "Ver meus contratos" }).click();
}

test("E15-F07B A1: the admin turns the portal access on and off and the client feels it", async ({
  page,
  browser,
  baseURL,
}) => {
  const adminErrors = watchConsole(page);
  const api = await newApiContext(AUTH_STATE_PATH);
  const person = await createPerson(api, "Cliente E2E Acesso Portal");
  await api.dispose();

  const clientContext = await browser.newContext({
    baseURL: baseURL ?? "",
    storageState: { cookies: [], origins: [] },
  });
  const client = await clientContext.newPage();
  const clientErrors = watchConsole(client);
  try {
    // sem o acesso ligado, o CPF é recusado
    await clientEnters(client, person.cpf);
    await expect(client.getByText(unauthorized)).toBeVisible();
    await expect(client).toHaveURL(/\/portal$/);

    // o ADMIN liga na ficha
    await page.goto(`/pessoas/${person.id}`);
    const access = page.getByRole("switch", { name: "Acesso ao portal" });
    await expect(access).toBeEnabled();
    await expect(access).not.toBeChecked();
    await access.click();
    await expect(page.getByText("Acesso liberado.", { exact: true })).toBeVisible();
    await expect(access).toBeChecked();

    // o CPF entra e vê a lista vazia
    await clientEnters(client, person.cpf);
    await expect(client).toHaveURL(/\/portal\/contratos$/);
    await expect(client.getByRole("heading", { level: 1, name: "Seus contratos" })).toBeVisible();
    await expect(client.getByText("Não encontramos contratos para este CPF.")).toBeVisible();

    // o ADMIN desliga; a sessão aberta do cliente cai na próxima ação
    await access.click();
    await expect(page.getByText("Acesso desligado. O cliente sai do portal na hora.")).toBeVisible();
    await expect(access).not.toBeChecked();
    await client.goto("/portal/contratos");
    await expect(client).toHaveURL(/\/portal\?sessao=vencida$/);
    await expect(client.getByText("Por segurança, entre de novo com o seu CPF.")).toBeVisible();

    // um novo login é recusado
    await client.getByLabel("CPF").fill(person.cpf);
    await client.getByRole("button", { name: "Ver meus contratos" }).click();
    await expect(client.getByText(unauthorized)).toBeVisible();
  } finally {
    await clientContext.close();
  }

  // a auditoria tem as duas ações, em ordem
  expect(await portalAuditActions(person.id)).toEqual(["PORTAL_ACCESS_ENABLED", "PORTAL_ACCESS_DISABLED"]);
  expect(adminErrors).toEqual([]);
  expect(clientErrors).toEqual([]);
});
