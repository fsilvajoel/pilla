import { describe, expect, it } from "vitest";
import { formatCentsInput, maskMoneyInput, MAX_CENTS, parseCentsInput } from "./currency-input";

describe("maskMoneyInput", () => {
  it("vazio continua vazio (campo não preenchido segue sem valor)", () => {
    expect(maskMoneyInput("")).toBe("");
  });

  it("zero digitado não aparece: o campo fica vazio até entrar um dígito diferente de zero", () => {
    expect(maskMoneyInput("0")).toBe("");
    expect(maskMoneyInput("000")).toBe("");
  });

  it("estilo caixa: os dígitos entram pela direita e os dois últimos são centavos", () => {
    expect(maskMoneyInput("5")).toBe("0,05");
    expect(maskMoneyInput("50")).toBe("0,50");
    expect(maskMoneyInput("500")).toBe("5,00");
    expect(maskMoneyInput("1000")).toBe("10,00");
    expect(maskMoneyInput("100000")).toBe("1.000,00");
    expect(maskMoneyInput("123456789")).toBe("1.234.567,89");
  });

  it("zeros à esquerda são descartados ao digitar", () => {
    expect(maskMoneyInput("005")).toBe("0,05");
    expect(maskMoneyInput("00100")).toBe("1,00");
  });

  it("apagar com backspace (texto mascarado menos o último caractere) remove o último dígito", () => {
    expect(maskMoneyInput("1.000,0")).toBe("100,00");
    expect(maskMoneyInput("0,0")).toBe("");
  });

  it("texto já mascarado é idempotente (valor inicial vindo do servidor não muda)", () => {
    expect(maskMoneyInput("1.000,00")).toBe("1.000,00");
    expect(maskMoneyInput("0,05")).toBe("0,05");
  });

  it("colar 'R$ 1.234,56' ou '1.234,56' resulta no mesmo valor, ignorando símbolos e separadores", () => {
    expect(maskMoneyInput("R$ 1.234,56")).toBe("1.234,56");
    expect(maskMoneyInput("1.234,56")).toBe("1.234,56");
    expect(maskMoneyInput("R$ 0,05")).toBe("0,05");
  });

  it("limite máximo: R$ 999.999.999,99; dígitos além do limite são ignorados", () => {
    expect(MAX_CENTS).toBe(99_999_999_999);
    expect(maskMoneyInput("99999999999")).toBe("999.999.999,99");
    expect(maskMoneyInput("999999999991")).toBe("999.999.999,99");
    expect(maskMoneyInput("1000000000000")).toBe("100.000.000,00");
  });
});

describe("formatCentsInput", () => {
  it("formata centavos inteiros em pt-BR com duas casas, inclusive zero", () => {
    expect(formatCentsInput(0)).toBe("0,00");
    expect(formatCentsInput(5)).toBe("0,05");
    expect(formatCentsInput(100_000)).toBe("1.000,00");
    expect(formatCentsInput(123_456_789)).toBe("1.234.567,89");
    expect(formatCentsInput(MAX_CENTS)).toBe("999.999.999,99");
  });
});

describe("parseCentsInput", () => {
  it("é o inverso da máscara: texto vazio vale zero e o texto mascarado vira centavos", () => {
    expect(parseCentsInput("")).toBe(0);
    expect(parseCentsInput("0,00")).toBe(0);
    expect(parseCentsInput("0,05")).toBe(5);
    expect(parseCentsInput("1.000,00")).toBe(100_000);
    expect(parseCentsInput("1.234.567,89")).toBe(123_456_789);
  });

  it("volta exatamente o que a máscara produz, para qualquer valor no limite", () => {
    for (const value of [0, 1, 5, 1000, 123_456_789, MAX_CENTS]) {
      expect(parseCentsInput(formatCentsInput(value))).toBe(value);
    }
  });
});
