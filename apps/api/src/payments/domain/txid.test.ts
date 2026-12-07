import { describe, expect, it } from "vitest";
import { txidFromUuid } from "./txid";

// E18-F01 (A4), ADR-0018 / E18 D4.
describe("txidFromUuid", () => {
  it("returns PL plus the last 12 hex digits in uppercase (14 chars, [A-Z0-9])", () => {
    const txid = txidFromUuid("0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b");
    expect(txid).toBe("PL0C1D2E3F4A5B");
    expect(txid).toMatch(/^[A-Z0-9]{14}$/);
  });

  it.each([
    "",
    "abc",
    "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5",
    "0190a1b2c3d47e5f8a9b0c1d2e3f4a5b",
    "zzzzzzzz-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  ])("refuses %j", (value) => {
    expect(() => txidFromUuid(value)).toThrow();
  });
});
