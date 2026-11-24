// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const logoutAdmin = vi.fn<() => Promise<void>>();
const clearSessionToken = vi.fn<() => Promise<void>>();
vi.mock("./auth", () => ({ logoutAdmin }));
vi.mock("./session", () => ({ clearSessionToken }));

const { endAdminSession } = await import("./end-session");

describe("endAdminSession", () => {
  beforeEach(() => {
    logoutAdmin.mockReset();
    clearSessionToken.mockReset();
    clearSessionToken.mockResolvedValue(undefined);
  });

  it("logs out on the API and clears the local cookie", async () => {
    logoutAdmin.mockResolvedValue(undefined);
    await endAdminSession();
    expect(logoutAdmin).toHaveBeenCalledTimes(1);
    expect(clearSessionToken).toHaveBeenCalledTimes(1);
  });

  it("still clears the cookie and resolves when the API is down (DEF-009)", async () => {
    logoutAdmin.mockRejectedValue(new TypeError("fetch failed"));
    await expect(endAdminSession()).resolves.toBeUndefined();
    expect(clearSessionToken).toHaveBeenCalledTimes(1);
  });
});
