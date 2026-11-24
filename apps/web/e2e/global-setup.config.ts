import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type FullConfig } from "@playwright/test";

// Arquivo *.config.* porque o Playwright exige export default no globalSetup e o lint (travas §3) só o libera para config.
// E14-F07 (D13): cria o ADMIN de teste com o db:seed-admin (senha aleatória gerada aqui, passada pelo stdin, nunca em
// arquivo), faz login uma vez pela tela e grava o storageState. O usuário é fixo ("e2e-admin"): o seed só troca o hash
// quando ele já existe, então o banco de dev não cresce a cada execução e nenhum outro admin é tocado.
export const E2E_ADMIN_USERNAME = "e2e-admin";
export const AUTH_STATE_PATH = path.resolve("e2e", ".auth", "admin.json"); // cwd = apps/web;
/** A senha desta execução, para os specs lerem (o processo do globalSetup é o mesmo dos testes). */
export const PASSWORD_ENV = "PILLA_E2E_ADMIN_PASSWORD";

function seedAdmin(password: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn("pnpm", ["--filter", "@pilla/api", "db:seed-admin", "--username", E2E_ADMIN_USERNAME], {
      stdio: ["pipe", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`db:seed-admin falhou (código ${String(code)}): ${stderr.trim()}`));
    });
    child.stdin.end(`${password}\n`);
  });
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  const password = randomBytes(24).toString("base64url"); // 32 caracteres, dentro da política de 12 a 200
  await seedAdmin(password);
  process.env[PASSWORD_ENV] = password;

  const baseURL = config.projects[0]?.use.baseURL;
  if (baseURL === undefined) throw new Error("baseURL ausente no playwright.config.ts");
  mkdirSync(path.dirname(AUTH_STATE_PATH), { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL });
    await page.goto("/login");
    await page.getByLabel("Usuário").fill(E2E_ADMIN_USERNAME);
    await page.getByLabel("Senha").fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL((url) => url.pathname === "/");
    await page.context().storageState({ path: AUTH_STATE_PATH });
  } finally {
    await browser.close();
  }
}
