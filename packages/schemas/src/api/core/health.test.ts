import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "./health";

describe("healthResponseSchema", () => {
  it.each([
    { status: "ok", database: "up", version: "0.0.0" },
    { status: "degraded", database: "down", version: "0.0.0" },
  ])("C29: aceita %j", (value) => {
    expect(healthResponseSchema.safeParse(value).success).toBe(true);
  });

  it.each([{}, { status: "ok" }, { status: "fail", database: "up" }, { status: "ok", database: "up", extra: 1 }, null])(
    "C30: rejeita %j",
    (value) => {
      expect(healthResponseSchema.safeParse(value).success).toBe(false);
    },
  );
});
