import { defineConfig } from "vitest/config";

// Contratos zod: limites no valor medido após a limpeza de testes (a validação de campo é coberta pelos testes HTTP da API).
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/index.ts"],
      thresholds: { lines: 69, branches: 81, functions: 82, statements: 70 },
    },
  },
});
