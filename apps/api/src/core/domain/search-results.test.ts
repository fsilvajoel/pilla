import { describe, expect, it } from "vitest";
import { cpfFromQuery, rankHits, type RankedHit } from "./search-results";

describe("cpfFromQuery", () => {
  it.each([
    ["52998224725", "52998224725"],
    ["529.982.247-25", "52998224725"],
    [" 529 982 247 25 ", "52998224725"],
  ])("reads %s as a CPF", (query, cpf) => {
    expect(cpfFromQuery(query)).toBe(cpf);
  });

  it.each(["5299822472", "529982247250", "ana 52998224725", "2026-0001", "ana"])(
    "does not read %s as a CPF",
    (query) => {
      expect(cpfFromQuery(query)).toBeNull();
    },
  );
});

describe("rankHits", () => {
  const hit = (kind: "person" | "loan", exact: boolean, value: string): RankedHit<string> => ({ kind, exact, value });

  it("puts exact first, then people, then loans, keeping the incoming order", () => {
    const ranked = rankHits([
      hit("loan", false, "l1"),
      hit("person", false, "p1"),
      hit("loan", true, "l2"),
      hit("person", true, "p2"),
      hit("person", false, "p3"),
    ]);
    expect(ranked.map((item) => item.value)).toEqual(["p2", "l2", "p1", "p3", "l1"]);
  });

  it("cuts at the maximum", () => {
    const many = Array.from({ length: 12 }, (_, n) => hit("person", false, String(n)));
    expect(rankHits(many)).toHaveLength(8);
    expect(rankHits(many, 3).map((item) => item.value)).toEqual(["0", "1", "2"]);
  });
});
