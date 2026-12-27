import { describe, expect, it } from "vitest";
import { formatReais } from "./portal-format";

describe("portal-format", () => {
  it("formata centavos em reais com vírgula", () => {
    expect(formatReais(114983)).toBe("R$ 1.149,83");
    expect(formatReais(0)).toBe("R$ 0,00");
    expect(formatReais(500000)).toBe("R$ 5.000,00");
  });
});
