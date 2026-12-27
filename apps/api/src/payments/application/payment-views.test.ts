import { describe, expect, it } from "vitest";
import { ProblemException } from "../../core/http/problem-exception";
import { lookedUp } from "./payment-views";

function detailOf(work: () => unknown): string | undefined {
  try {
    work();
  } catch (error) {
    return error instanceof ProblemException ? `${error.code}: ${error.detail}` : undefined;
  }
  return undefined;
}

describe("payment views: dado que falta em outro módulo", () => {
  it("lookedUp answers INTERNAL_ERROR when the id is missing and the value when it is there", () => {
    expect(detailOf(() => lookedUp(new Map(), "x", "Pessoa"))).toBe(
      "INTERNAL_ERROR: Pessoa do pagamento não encontrado.",
    );
    expect(lookedUp(new Map([["x", "Ana"]]), "x", "Pessoa")).toBe("Ana");
  });
});
