import { defineConfig } from "vitest/config";

// Migração e repositórios: 100% como em packages/schemas. O schema.ts é declarativo (os callbacks de
// índice só rodam no drizzle-kit) e é conferido pelos testes de banco, não pela cobertura.
const fromEnv = Number(process.env.TEST_MAX_WORKERS);
const workers = Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : process.env.CI ? 4 : 1;

export default defineConfig({
  test: {
    // Cada arquivo sobe um PGlite (~centenas de MB de WASM). Local (VM de pouca RAM): serial, ou N
    // workers com TEST_MAX_WORKERS. No CI (runner de 16 GB): paralelo; sem teste compartilhando estado.
    ...(workers > 1 ? { maxWorkers: workers } : { fileParallelism: false }),
    // Em paralelo cada worker compila o WASM do PGlite ao mesmo tempo; o limite padrão de 5 s estoura sob carga.
    ...(workers > 1 ? { testTimeout: 30_000, hookTimeout: 30_000 } : {}),
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/**/test-*.ts", "src/**/infra/schema.ts"],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
