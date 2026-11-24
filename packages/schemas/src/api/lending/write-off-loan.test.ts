import { describe, expect, it } from "vitest";
import { writeOffLoanRequest } from "./write-off-loan";

describe("writeOffLoanRequest (E10-F07, A4)", () => {
  it("C5 (A4): accepts a useful reason and trims it", () => {
    expect(writeOffLoanRequest.parse({ reason: "  cliente sumiu  " })).toEqual({ reason: "cliente sumiu" });
  });

  it("C5 (A4): rejects a blank, a missing reason and an unknown key", () => {
    expect(writeOffLoanRequest.safeParse({ reason: "   " }).success).toBe(false);
    expect(writeOffLoanRequest.safeParse({}).success).toBe(false);
    expect(writeOffLoanRequest.safeParse({ reason: "x", extra: 1 }).success).toBe(false);
  });
});
