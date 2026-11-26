import { describe, expect, it } from "vitest";
import {
  DATE_ERROR,
  MONEY_ERROR,
  RATE_ERROR,
  normalizeDecimalText,
  parsePositiveCents,
  parseRateBps,
  parseWholeNumber,
  validateMoney,
  validateRate,
  validateRequiredDate,
  validateWholeNumber,
} from "./input-rules";

describe("decimal input (DEF-021)", () => {
  it("normalizes natural typing to two decimals with comma", () => {
    expect(normalizeDecimalText("1000")).toBe("1000,00");
    expect(normalizeDecimalText(" 1000 ")).toBe("1000,00");
    expect(normalizeDecimalText("1.000")).toBe("1.000,00");
    expect(normalizeDecimalText("1000,5")).toBe("1000,50");
    expect(normalizeDecimalText("6.5")).toBe("6,50");
    expect(normalizeDecimalText("1,234.56")).toBe("1,234.56");
  });

  it.each([
    ["1000", 100000],
    ["1000,5", 100050],
    ["1.000,00", 100000],
    ["1000.00", 100000],
    ["0,01", 1],
  ])("parses money %j to %d cents", (text, expected) => {
    expect(parsePositiveCents(text)).toBe(expected);
  });

  it("accepts valid money", () => {
    expect(validateMoney("1.500,00")).toBe(true);
  });

  it.each(["", "0", "0,00", "-1", "abc", "1,234.56", "1000,555"])("refuses money %j", (text) => {
    expect(parsePositiveCents(text)).toBeNull();
    expect(validateMoney(text)).toBe(MONEY_ERROR);
  });

  it.each([
    ["6", 600],
    ["6,5", 650],
    ["6.33", 633],
    ["6,33", 633],
    ["0", 0],
    ["99,99", 9999],
  ])("parses rate %j to %d bps", (text, expected) => {
    expect(parseRateBps(text)).toBe(expected);
    expect(validateRate(text)).toBe(true);
  });

  it.each(["", "100", "100,00", "6,333", "1.000,00", "-1", "abc"])("refuses rate %j", (text) => {
    expect(parseRateBps(text)).toBeNull();
    expect(validateRate(text)).toBe(RATE_ERROR);
  });

  it("parses whole numbers with a minimum", () => {
    expect(parseWholeNumber(" 6 ", 1)).toBe(6);
    expect(parseWholeNumber("0", 0)).toBe(0);
    expect(parseWholeNumber("0", 1)).toBeNull();
    expect(parseWholeNumber("2,5", 1)).toBeNull();
    expect(parseWholeNumber("", 0)).toBeNull();
    expect(validateWholeNumber(1)("6")).toBe(true);
    expect(validateWholeNumber(1)("0")).toBe("Informe um número inteiro a partir de 1.");
  });

  it("requires a date", () => {
    expect(validateRequiredDate("")).toBe(DATE_ERROR);
    expect(validateRequiredDate("2026-12-14")).toBe(true);
  });
});
