import { describe, expect, it } from "vitest";
import { cpfError, maskPixKey, phoneError, phoneToE164, pixKeyError, pixKeyToSend } from "./masks";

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
