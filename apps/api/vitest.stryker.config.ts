import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// Mutação só no domínio (ADR-0017): os testes de banco e HTTP estouram a rodada inicial do Stryker.
export default mergeConfig(base, defineConfig({ test: { include: ["src/**/domain/**/*.test.ts"] } }));
