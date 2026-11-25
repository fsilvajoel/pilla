import { describe, expect, it } from "vitest";
import { createPixKeyRequest, updatePixKeyRequest } from "./pix-key";

describe("createPixKeyRequest", () => {
  it("devolve o valor na forma canônica do tipo", () => {
    const parsed = createPixKeyRequest.parse({ type: "CPF", value: "529.982.247-25" });

    expect(parsed).toEqual({ type: "CPF", value: "52998224725" });
  });

  it("recusa valor que não é válido para o tipo, apontando o campo value", () => {
    const result = createPixKeyRequest.safeParse({ type: "CPF", value: "123" });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["value"]);
    expect(result.error?.issues[0]?.message).toContain("CPF inválido");
  });
});

describe("updatePixKeyRequest", () => {
  it("recusa type e value juntos quando o valor não serve para o tipo", () => {
    const result = updatePixKeyRequest.safeParse({ type: "PHONE", value: "529982" });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["value"]);
  });

  it("aceita type e value coerentes e envio parcial sem validar contra o tipo gravado", () => {
    expect(updatePixKeyRequest.safeParse({ type: "EMAIL", value: "a@example.com" }).success).toBe(true);
    expect(updatePixKeyRequest.safeParse({ value: "qualquer" }).success).toBe(true);
    expect(updatePixKeyRequest.safeParse({ type: "CPF" }).success).toBe(true);
  });
});
