import { describe, expect, it } from "vitest";
import { nextId } from "./monotonic-id";

describe("nextId", () => {
  it("returns increasing ids even when the clock does not move", () => {
    const ids = [nextId(1_000), nextId(1_000), nextId(500)];
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(3);
  });
});
