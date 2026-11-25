import { describe, expect, it } from "vitest";
import { brToIso, dateToIso, isoToBr, isoToDate, maskDateInput } from "./date-input";

describe("maskDateInput", () => {
  it("insere as barras e descarta o que não é dígito", () => {
    expect(maskDateInput("3")).toBe("3");
    expect(maskDateInput("311")).toBe("31/1");
    expect(maskDateInput("31122024")).toBe("31/12/2024");
    expect(maskDateInput("31/12/2024999")).toBe("31/12/2024");
    expect(maskDateInput("ab")).toBe("");
  });
});

describe("brToIso", () => {
  it("converte data válida", () => {
    expect(brToIso("31/01/1990")).toBe("1990-01-31");
    expect(brToIso("29/02/2024")).toBe("2024-02-29");
  });
  it("recusa data inexistente", () => {
    expect(brToIso("31/02/2024")).toBeNull();
    expect(brToIso("29/02/2023")).toBeNull();
    expect(brToIso("31/04/2024")).toBeNull();
    expect(brToIso("00/01/2024")).toBeNull();
    expect(brToIso("01/13/2024")).toBeNull();
    expect(brToIso("01/01/0000")).toBeNull();
  });
  it("recusa texto incompleto ou fora do formato", () => {
    expect(brToIso("")).toBeNull();
    expect(brToIso("1/1/2024")).toBeNull();
    expect(brToIso("2024-01-31")).toBeNull();
  });
});

describe("isoToBr", () => {
  it("converte e recusa", () => {
    expect(isoToBr("1990-01-31")).toBe("31/01/1990");
    expect(isoToBr("2023-02-29")).toBe("");
    expect(isoToBr("")).toBe("");
    expect(isoToBr("31/01/1990")).toBe("");
  });
});

describe("isoToDate / dateToIso", () => {
  it("faz ida e volta sem deslocar o dia", () => {
    const date = isoToDate("2024-03-01");
    expect(date?.getFullYear()).toBe(2024);
    expect(date?.getMonth()).toBe(2);
    expect(date?.getDate()).toBe(1);
    expect(date ? dateToIso(date) : "").toBe("2024-03-01");
    expect(isoToDate("2023-02-30")).toBeUndefined();
  });
});
