import { describe, expect, it } from "vitest";
import { foldText } from "./fold-text";

describe("foldText", () => {
  it("removes accents and lowercases", () => {
    expect(foldText("JOÃO Conceição Ñandú")).toBe("joao conceicao nandu");
  });
});
