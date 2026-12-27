import { describe, expect, it } from "vitest";
import { formatMoney } from "./treasury-format";

describe("treasury-format", () => {
  it("formata centavos com sinal em reais", () => {
    expect(formatMoney(123456)).toBe("R$ 1.234,56");
    expect(formatMoney(-1000)).toBe("-R$ 10,00");
    expect(formatMoney(0)).toBe("R$ 0,00");
  });
});
