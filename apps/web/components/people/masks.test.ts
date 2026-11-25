import { describe, expect, it } from "vitest";
import {
  cepDigits,
  cepError,
  cpfError,
  maskCep,
  maskCnpj,
  maskCpf,
  maskPhone,
  maskPixKey,
  phoneError,
  phoneToE164,
  pixKeyError,
  pixKeyToSend,
} from "./masks";

describe("máscaras", () => {
  it("CPF desde o primeiro dígito", () => {
    expect(
      ["1", "123", "1234", "123456", "1234567", "123456789", "1234567890", "12345678901", "123456789012"].map(maskCpf),
    ).toEqual([
      "1",
      "123",
      "123.4",
      "123.456",
      "123.456.7",
      "123.456.789",
      "123.456.789-0",
      "123.456.789-01",
      "123.456.789-01",
    ]);
    expect(maskCpf("abc")).toBe("");
  });
  it("CNPJ", () => {
    expect(maskCnpj("11222333000181")).toBe("11.222.333/0001-81");
    expect(maskCnpj("1122")).toBe("11.22");
  });
  it("telefone fixo, celular e E.164", () => {
    expect(maskPhone("1")).toBe("(1");
    expect(maskPhone("1134567890")).toBe("(11) 3456-7890");
    expect(maskPhone("11987654321")).toBe("(11) 98765-4321");
    expect(maskPhone("+5511987654321")).toBe("(11) 98765-4321");
    expect(maskPhone("")).toBe("");
  });
  it("CEP", () => {
    expect(maskCep("01001000")).toBe("01001-000");
    expect(maskCep("0100")).toBe("0100");
    expect(cepDigits("01001-000")).toBe("01001000");
  });
});

describe("validação", () => {
  it("CPF", () => {
    expect(cpfError("")).toBeNull();
    expect(cpfError("529.982.247-25")).toBeNull();
    expect(cpfError("529.982.247-26")).toBe("CPF inválido");
    expect(cpfError("529.982")).toBe("CPF deve ter 11 dígitos");
  });
  it("telefone e envio em E.164", () => {
    expect(phoneError("(11) 98765-4321")).toBeNull();
    expect(phoneError("(11) 9876")).not.toBeNull();
    expect(phoneToE164("(11) 98765-4321")).toBe("+5511987654321");
    expect(phoneToE164("(11) 9")).toBe("(11) 9");
  });
  it("CEP", () => {
    expect(cepError("01001-000")).toBeNull();
    expect(cepError("0100")).toBe("CEP deve ter 8 dígitos");
    expect(cepError("")).toBeNull();
  });
  it("chave PIX por tipo", () => {
    expect(maskPixKey("CPF", "52998224725")).toBe("529.982.247-25");
    expect(maskPixKey("EMAIL", "a@b.com")).toBe("a@b.com");
    expect(pixKeyError("CPF", "123.456")).not.toBeNull();
    expect(pixKeyError("CPF", "529.982.247-25")).toBeNull();
    expect(pixKeyError("CNPJ", "11.222.333/0001-81")).toBeNull();
    expect(pixKeyError("PHONE", "(11) 98765-4321")).toBeNull();
    expect(pixKeyError("EMAIL", "ana@")).not.toBeNull();
    expect(pixKeyError("RANDOM", "123e4567-e89b-42d3-a456-426614174000")).toBeNull();
    expect(pixKeyError("RANDOM", "123")).not.toBeNull();
    expect(pixKeyToSend("CPF", "529.982.247-25")).toBe("52998224725");
    expect(pixKeyToSend("PHONE", "(11) 98765-4321")).toBe("+5511987654321");
  });
});
