import { describe, expect, it } from "vitest";
import { parseProblem } from "./problem";

const validProblem = {
  title: "Dados inválidos",
  status: 400,
  detail: "Há campos inválidos",
  code: "VALIDATION_FAILED",
  errors: [
    { field: "cpf", message: "CPF inválido" },
    { field: "phone", message: "Telefone inválido" },
  ],
};

describe("parseProblem", () => {
  it("corpo problem+json válido vira ApiProblem com os campos", () => {
    const err = parseProblem(400, validProblem);
    expect(err.status).toBe(400);
    expect(err.code).toBe("VALIDATION_FAILED");
    expect(err.message).toBe("Há campos inválidos");
    expect(err.fieldMessages()).toEqual({ cpf: "CPF inválido", phone: "Telefone inválido" });
  });

  it.each([null, "texto", 42, { foo: "bar" }, { ...validProblem, code: "OUTRO" }])(
    "corpo que não é problem (%j) vira ApiProblem genérico",
    (body) => {
      const err = parseProblem(500, body);
      expect(err.status).toBe(500);
      expect(err.code).toBeNull();
      expect(err.message).toBe("Falha na API (HTTP 500)");
    },
  );
});
