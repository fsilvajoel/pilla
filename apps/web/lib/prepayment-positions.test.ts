import { describe, expect, it } from "vitest";
import {
  parsePositionsText,
  positionsFromEvery,
  validateEveryPeriods,
  validatePositionsText,
} from "./prepayment-positions";

describe("positionsFromEvery", () => {
  it("a cada 2 em 6 parcelas dá [2, 4, 6]", () => {
    expect(positionsFromEvery(2, 6)).toEqual([2, 4, 6]);
  });
  it("a cada 4 em 10 parcelas dá [4, 8]", () => {
    expect(positionsFromEvery(4, 10)).toEqual([4, 8]);
  });
  it("a cada 1 dá todas as posições", () => {
    expect(positionsFromEvery(1, 3)).toEqual([1, 2, 3]);
  });
  it("N maior que o prazo, zero ou fracionário dá lista vazia", () => {
    expect(positionsFromEvery(7, 6)).toEqual([]);
    expect(positionsFromEvery(0, 6)).toEqual([]);
    expect(positionsFromEvery(1.5, 6)).toEqual([]);
    expect(positionsFromEvery(2, 0)).toEqual([]);
  });
});

describe("parsePositionsText (RF-201)", () => {
  it("aceita vírgula, espaço e ponto e vírgula, e ordena", () => {
    expect(parsePositionsText("6, 2;4 ", 6)).toEqual({ ok: true, positions: [2, 4, 6] });
  });
  it("recusa lista vazia", () => {
    expect(parsePositionsText("  ", 6)).toEqual({
      ok: false,
      message: "Informe ao menos um mês de reforço, como 2, 4, 6.",
    });
  });
  it("recusa texto que não é inteiro", () => {
    expect(parsePositionsText("2, a", 6).ok).toBe(false);
    expect(parsePositionsText("2,5", 6)).toEqual({ ok: true, positions: [2, 5] });
    expect(parsePositionsText("2.5", 6).ok).toBe(false);
    expect(parsePositionsText("-2", 6).ok).toBe(false);
  });
  it("recusa duplicata", () => {
    expect(parsePositionsText("2, 2", 6)).toEqual({ ok: false, message: "Há meses repetidos na lista de reforços." });
  });
  it("recusa posição fora de 1..N", () => {
    expect(parsePositionsText("0, 2", 6)).toEqual({
      ok: false,
      message: "Cada mês de reforço deve estar entre 1 e 6.",
    });
    expect(parsePositionsText("2, 7", 6).ok).toBe(false);
  });
  it("sem nº de parcelas válido só confere o formato e o mínimo", () => {
    expect(parsePositionsText("2, 40", null)).toEqual({ ok: true, positions: [2, 40] });
    expect(parsePositionsText("0", null)).toEqual({
      ok: false,
      message: "Cada mês de reforço deve ser maior que zero.",
    });
  });
});

describe("regras de campo", () => {
  it("validatePositionsText usa o nº de parcelas digitado", () => {
    expect(validatePositionsText("2, 4, 6", "6")).toBe(true);
    expect(validatePositionsText("2, 4, 6", "5")).toBe("Cada mês de reforço deve estar entre 1 e 5.");
    expect(validatePositionsText("2, 4, 6", "")).toBe(true);
  });
  it("validateEveryPeriods", () => {
    expect(validateEveryPeriods("2", "6")).toBe(true);
    expect(validateEveryPeriods("6", "6")).toBe(true);
    expect(validateEveryPeriods("7", "6")).toBe("A periodicidade do reforço não pode passar do número de parcelas.");
    expect(validateEveryPeriods("0", "6")).toBe("Informe um número inteiro a partir de 1.");
    expect(validateEveryPeriods("x", "6")).toBe("Informe um número inteiro a partir de 1.");
    expect(validateEveryPeriods("3", "")).toBe(true);
  });
});
