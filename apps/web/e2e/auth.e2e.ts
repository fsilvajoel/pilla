import { expect, test } from "@playwright/test";
import { AUTH_STATE_PATH, E2E_ADMIN_USERNAME, PASSWORD_ENV } from "./global-setup.config";

// E14-F07 (C1 a C3): login, senha errada e logout, com a autenticação LIGADA (PILLA_E2E_AUTH=1, ver playwright.config.ts).
// Sem storageState: cada teste parte de um navegador sem sessão. No máximo 3 logins por execução (limite de 5/min por IP,
// já com 1 do globalSetup).
const SESSION_COOKIE = "pilla_session";

function password(): string {
  const value = process.env[PASSWORD_ENV];
  if (value === undefined) throw new Error("globalSetup não rodou: senha do admin de teste ausente");
  return value;
}

test.use({ storageState: { cookies: [], origins: [] } });

test("C1: protected route redirects to /login and returns after login", async ({ page }) => {
  await page.goto("/pessoas");
  await expect(page).toHaveURL(/\/login\?next=%2Fpessoas$/);
  await page.getByLabel("Usuário").fill(E2E_ADMIN_USERNAME);
  await page.getByLabel("Senha").fill(password());
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/pessoas$/);
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
});

test("C2: wrong password shows the error, stays on /login and sets no cookie", async ({ page, context }) => {
  await page.goto("/login");
  await page.getByLabel("Usuário").fill(E2E_ADMIN_USERNAME);
  await page.getByLabel("Senha").fill(`${password()}-errada`);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.locator("form [role=alert]")).toHaveText("Usuário ou senha inválidos.");
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.cookies()).some((cookie) => cookie.name === SESSION_COOKIE)).toBe(false);
});

test("C3: Sair ends the session and /pessoas asks for login again", async ({ page }) => {
  await page.goto("/pessoas");
  await page.getByLabel("Usuário").fill(E2E_ADMIN_USERNAME);
  await page.getByLabel("Senha").fill(password());
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/pessoas$/);
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/pessoas");
  await expect(page).toHaveURL(/\/login\?next=%2Fpessoas$/);
});

test.describe("saved session", () => {
  test.use({ storageState: AUTH_STATE_PATH });

  test("C4: the storageState from globalSetup opens /pessoas without a new login", async ({ page }) => {
    await page.goto("/pessoas");
    await expect(page).toHaveURL(/\/pessoas$/);
    await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  });
});
