import { defineConfig, devices } from "@playwright/test";

// Testes e2e do web (gate e2e do harness, harness.project.yaml gates.e2e). Só Chromium. As telas de pessoas e de
// contratos falam com a API real (Postgres do .env já migrado e semeado: db:migrate, db:seed); as demais usam mock.
const port = 3100;
const baseURL = `http://127.0.0.1:${String(port)}`;
// Uma API só para todo o e2e, em porta própria (3101), para não depender da PILLA_API_PORT do .env.
const apiPort = 3101;
const apiURL = `http://127.0.0.1:${String(apiPort)}`;

// Dois modos, nunca juntos (só há as portas 3100/3101): o padrão roda os e2e antigos com a autenticação desligada;
// com PILLA_E2E_AUTH=1 (`pnpm e2e:auth`) liga a autenticação e roda só os specs que dependem do login do ADMIN
// (e2e/auth.e2e.ts e e2e/portal-access.e2e.ts), com o globalSetup do ADMIN de teste.
const authSpecs = ["**/auth.e2e.ts", "**/portal-access.e2e.ts"];
const authMode = process.env.PILLA_E2E_AUTH === "1";
const enforced = String(authMode);

export default defineConfig({
  testDir: "./e2e",
  testMatch: authMode ? authSpecs : ["**/*.e2e.ts", "**/*.spec.ts"],
  testIgnore: authMode ? [] : authSpecs,
  ...(authMode ? { globalSetup: "./e2e/global-setup.config.ts" } : {}),
  fullyParallel: false,
  workers: 1, // um `next dev` e uma API compartilhados: em paralelo a primeira compilação das rotas trava
  forbidOnly: true,
  retries: 0,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Porta própria (3100) para não colidir com o `pnpm dev` (3000); reaproveita um servidor já de pé fora do CI.
  webServer: [
    {
      // API NestJS; o script `start` do @pilla/api lê DATABASE_URL do .env da raiz.
      command: "pnpm --filter @pilla/api start",
      url: `${apiURL}/api/v1/health`,
      reuseExistingServer: process.env.CI === undefined,
      timeout: 120_000,
      // Auth desligada nos e2e antigos; ligada só no spec de login (PILLA_E2E_AUTH=1).
      env: { PILLA_API_PORT: String(apiPort), PILLA_AUTH_ENFORCED: enforced },
    },
    {
      command: `pnpm exec next dev --hostname 127.0.0.1 --port ${String(port)}`,
      url: baseURL,
      reuseExistingServer: process.env.CI === undefined,
      timeout: 120_000,
      env: { PILLA_API_URL: `${apiURL}/api/v1`, PILLA_AUTH_ENFORCED: enforced },
    },
  ],
});
