// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), delete: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: () => Promise.resolve(store), headers: vi.fn() }));

import { writeSessionToken } from "./session";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("cookie de sessão", () => {
  it("grava HttpOnly, Secure, Lax e Path=/ sem Max-Age", async () => {
    await writeSessionToken("abc");
    expect(store.set).toHaveBeenCalledWith("pilla_session", "abc", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
  });
});
