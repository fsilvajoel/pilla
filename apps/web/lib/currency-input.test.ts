import { describe, expect, it } from "vitest";
import {
  caretPosition,
  completeMoneyInput,
  formatCentsInput,
  maskMoneyInput,
  MAX_CENTS,
  parseCentsInput,
} from "./currency-input";

describe("maskMoneyInput (enquanto digita: reais inteiros, vírgula inicia os centavos)", () => {
  it("vazio continua vazio", () => {
    expect(maskMoneyInput("")).toBe("");
  });

  it("digitar reais inteiros põe o ponto de milhar na hora", () => {
    expect(maskMoneyInput("5")).toBe("5");
    expect(maskMoneyInput("1000")).toBe("1.000");
    expect(maskMoneyInput("123456789")).toBe("123.456.789");
  });

  it("a vírgula começa os centavos e aceita até duas casas", () => {
    expect(maskMoneyInput("5,")).toBe("5,");
    expect(maskMoneyInput("5,5")).toBe("5,5");
    expect(maskMoneyInput("1000,50")).toBe("1.000,50");
    expect(maskMoneyInput("1000,505")).toBe("1.000,50");
  });

  it("zero à esquerda some, e 0,5 fica com a vírgula de centavos", () => {
    expect(maskMoneyInput("0")).toBe("");
    expect(maskMoneyInput("0,")).toBe("0,");
    expect(maskMoneyInput("0,5")).toBe("0,5");
    expect(maskMoneyInput("007")).toBe("7");
  });

  it("texto já formatado é idempotente (valor inicial vindo do servidor não muda)", () => {
    expect(maskMoneyInput("1.000,00")).toBe("1.000,00");
    expect(maskMoneyInput("1.000,5")).toBe("1.000,5");
  });

  it("colar 'R$ 1.234,56' funciona; ponto com 1 ou 2 dígitos no fim é decimal ('1234.56', '10.5')", () => {
    expect(maskMoneyInput("R$ 1.234,56")).toBe("1.234,56");
    expect(maskMoneyInput("1234.56")).toBe("1.234,56");
    expect(maskMoneyInput("10.5")).toBe("10,5");
    expect(maskMoneyInput("1.234")).toBe("1.234");
  });

  it("limite máximo: R$ 999.999.999,99; dígitos além do limite são descartados", () => {
    expect(MAX_CENTS).toBe(99_999_999_999);
    expect(maskMoneyInput("999999999")).toBe("999.999.999");
    expect(maskMoneyInput("9999999999")).toBe("999.999.999");
    expect(maskMoneyInput("999999999,999")).toBe("999.999.999,99");
  });
});

describe("completeMoneyInput (no blur: completa as casas)", () => {
  it("vazio fica vazio", () => {
    expect(completeMoneyInput("")).toBe("");
  });

  it("reais sem vírgula ganham ,00", () => {
    expect(completeMoneyInput("1.000")).toBe("1.000,00");
    expect(completeMoneyInput("5")).toBe("5,00");
  });

  it("uma casa vira duas; vírgula sem casas vira ,00", () => {
    expect(completeMoneyInput("1.000,5")).toBe("1.000,50");
    expect(completeMoneyInput("1000,")).toBe("1.000,00");
    expect(completeMoneyInput("0,5")).toBe("0,50");
  });

  it("valor já completo não muda", () => {
    expect(completeMoneyInput("1.000,00")).toBe("1.000,00");
    expect(completeMoneyInput("1.000,50")).toBe("1.000,50");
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
  it("vazio vale zero e o texto (digitado ou completo) vira centavos inteiros", () => {
    expect(parseCentsInput("")).toBe(0);
    expect(parseCentsInput("0,00")).toBe(0);
    expect(parseCentsInput("0,05")).toBe(5);
    expect(parseCentsInput("5")).toBe(500);
    expect(parseCentsInput("1.000")).toBe(100_000);
    expect(parseCentsInput("1.000,5")).toBe(100_050);
    expect(parseCentsInput("1.234.567,89")).toBe(123_456_789);
  });

  it("volta exatamente o que a formatação produz, para valores no limite", () => {
    for (const value of [0, 1, 5, 1000, 123_456_789, MAX_CENTS]) {
      expect(parseCentsInput(formatCentsInput(value))).toBe(value);
    }
  });
});

describe("caretPosition (cursor no meio do texto depois de reformatar)", () => {
  it("mantém o cursor depois do mesmo dígito ou vírgula após a máscara", () => {
    expect(caretPosition("1000", 2, "1.000")).toBe(3);
    expect(caretPosition("1000,", 5, "1.000,")).toBe(6);
    expect(caretPosition("1.000", 0, "1.000")).toBe(0);
    expect(caretPosition("123", 3, "123")).toBe(3);
  });

  it("sem caractere antes do cursor fica no início; vazio fica em zero", () => {
    expect(caretPosition("", 0, "")).toBe(0);
    expect(caretPosition("0005", 0, "5")).toBe(0);
  });

  it("com zeros à esquerda removidos, o cursor vai para a posição equivalente", () => {
    expect(caretPosition("0005", 4, "5")).toBe(1);
  });

  it("dígitos descartados pelo limite deixam o cursor no fim do texto mascarado", () => {
    expect(caretPosition("9999999999", 10, "999.999.999")).toBe(11);
  });
});
