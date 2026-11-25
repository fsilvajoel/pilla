import { describe, expect, it } from "vitest";
import { canonicalBrazilianPhone, canonicalPixKey, isValidCnpj, isValidCpfDigits } from "./pix-key-value";

describe("isValidCnpj", () => {
  it.each(["11222333000181", "11444777000161", "00000009000100"])("aceita %s", (cnpj) => {
    expect(isValidCnpj(cnpj)).toBe(true);
  });
  it.each(["11222333000182", "00000000000000", "1122233300018", "abcdefghijklmn"])("recusa %s", (cnpj) => {
    expect(isValidCnpj(cnpj)).toBe(false);
  });
});

describe("isValidCpfDigits", () => {
  it("confere dígitos verificadores e sequências repetidas", () => {
    expect(isValidCpfDigits("52998224725")).toBe(true);
    expect(isValidCpfDigits("52998224726")).toBe(false);
    expect(isValidCpfDigits("11111111111")).toBe(false);
    expect(isValidCpfDigits("5299822472")).toBe(false);
  });
});

describe("canonicalBrazilianPhone", () => {
  it.each([
    ["+5511987654321", "+5511987654321"],
    ["(11) 98765-4321", "+5511987654321"],
    ["11987654321", "+5511987654321"],
    ["(11) 3456-7890", "+551134567890"],
  ])("%s vira %s", (input, expected) => {
    expect(canonicalBrazilianPhone(input)).toBe(expected);
  });
  it.each(["987654321", "+351912345678", "(11) 88765-4321", "abc", ""])("recusa %s", (input) => {
    expect(canonicalBrazilianPhone(input)).toBeNull();
  });
});

describe("canonicalPixKey", () => {
  it("normaliza cada tipo", () => {
    expect(canonicalPixKey("CPF", "529.982.247-25")).toBe("52998224725");
    expect(canonicalPixKey("CNPJ", "11.222.333/0001-81")).toBe("11222333000181");
    expect(canonicalPixKey("EMAIL", " a@example.com ")).toBe("a@example.com");
    expect(canonicalPixKey("RANDOM", "123E4567-E89B-42D3-A456-426614174000")).toBe(
      "123e4567-e89b-42d3-a456-426614174000",
    );
  });
  it("recusa valor de outro tipo", () => {
    expect(canonicalPixKey("CPF", "123")).toBeNull();
    expect(canonicalPixKey("CNPJ", "52998224725")).toBeNull();
    expect(canonicalPixKey("EMAIL", "11987654321")).toBeNull();
    expect(canonicalPixKey("RANDOM", "52998224725")).toBeNull();
    expect(canonicalPixKey("PHONE", "529982")).toBeNull();
  });
});
