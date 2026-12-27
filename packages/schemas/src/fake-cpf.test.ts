import { describe, expect, it } from "vitest";
import { cpfSchema } from "./common";
import { fakeCpf } from "./fake-cpf";

describe("fakeCpf", () => {
  it("mesmo seed gera o mesmo CPF", () => {
    expect(fakeCpf(123)).toBe(fakeCpf(123));
  });

  it("os 2 últimos dígitos são verificadores válidos segundo o cpfSchema", () => {
    for (const seed of [1, 42, 52_998_224, 123_456_789, 999_999_998]) {
      const cpf = fakeCpf(seed);
      expect(cpf).toHaveLength(11);
      expect(cpfSchema.safeParse(cpf).success).toBe(true);
    }
  });

  it.each([1.5, -1, 1_000_000_000, Number.NaN, Number.POSITIVE_INFINITY])(
    "lança RangeError para seed inválido %s",
    (seed) => {
      expect(() => fakeCpf(seed)).toThrow(RangeError);
    },
  );

  it("lança RangeError quando os 9 dígitos são todos iguais", () => {
    expect(() => fakeCpf(111_111_111)).toThrow(RangeError);
    expect(() => fakeCpf(0)).toThrow(RangeError);
  });
});
