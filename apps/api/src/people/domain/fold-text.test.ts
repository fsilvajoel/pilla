import { describe, expect, it } from "vitest";
import { escapeLike, foldText } from "./fold-text";

describe("foldText", () => {
  it("removes accents and lowercases", () => {
    expect(foldText("JOÃO Conceição Ñandú")).toBe("joao conceicao nandu");
  });

  it("keeps digits, punctuation and plain text", () => {
    expect(foldText("2026-0001 abc")).toBe("2026-0001 abc");
  });
});

describe("escapeLike", () => {
  it("escapes the like wildcards and the backslash", () => {
    expect(escapeLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });
});
