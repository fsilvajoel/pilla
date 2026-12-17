import { describe, expect, it } from "vitest";
import { normalizeUsername, validatePassword, validateUsername } from "./admin-user";

describe("normalizeUsername (RN-A07)", () => {
  it("remove espaços nas extremidades", () => {
    expect(normalizeUsername("  joao  ")).toBe("joao");
  });

  it("não altera caixa (busca é case-insensitive na aplicação)", () => {
    expect(normalizeUsername("Joao")).toBe("Joao");
    expect(normalizeUsername("JOAO")).toBe("JOAO");
  });
});

describe("validateUsername (RN-A07)", () => {
  it("aceita login válido", () => {
    expect(validateUsername("joao").username).toBe("joao");
  });

  it("aceita login com exatamente 1 caractere", () => {
    expect(validateUsername("a").username).toBe("a");
  });

  it("aceita login com exatamente 100 caracteres", () => {
    expect(validateUsername("a".repeat(100)).username).toBe("a".repeat(100));
  });

  it("rejeita login vazio", () => {
    expect(() => validateUsername("")).toThrow("o login deve ter de 1 a 100 caracteres");
  });

  it("rejeita login só com espaços (após trim fica vazio)", () => {
    expect(() => validateUsername("   ")).toThrow("o login deve ter de 1 a 100 caracteres");
  });

  it("rejeita login com 101 caracteres", () => {
    expect(() => validateUsername("a".repeat(101))).toThrow("o login deve ter de 1 a 100 caracteres");
  });
});

describe("validatePassword (mesma política do seed-admin)", () => {
  it("aceita senha com exatamente 6 caracteres", () => {
    expect(() => {
      validatePassword("a".repeat(6));
    }).not.toThrow();
  });

  it("aceita senha com exatamente 200 caracteres", () => {
    expect(() => {
      validatePassword("a".repeat(200));
    }).not.toThrow();
  });

  it("rejeita senha com 5 caracteres", () => {
    expect(() => {
      validatePassword("a".repeat(5));
    }).toThrow("a senha deve ter de 6 a 200 caracteres");
  });

  it("rejeita senha com 201 caracteres", () => {
    expect(() => {
      validatePassword("a".repeat(201));
    }).toThrow("a senha deve ter de 6 a 200 caracteres");
  });
});
