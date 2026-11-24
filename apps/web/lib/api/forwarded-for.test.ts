// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const incoming = vi.hoisted(() => ({ value: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(incoming.value) }));

import { forwardedForHeader } from "./forwarded-for";

beforeEach(() => {
  incoming.value = new Headers();
});

describe("forwardedForHeader", () => {
  it("repassa x-forwarded-for do proxy", async () => {
    incoming.value = new Headers({ "x-forwarded-for": "203.0.113.9", "x-real-ip": "198.51.100.1" });
    expect(await forwardedForHeader()).toEqual({ "x-forwarded-for": "203.0.113.9" });
  });

  it("cai para x-real-ip quando não há x-forwarded-for", async () => {
    incoming.value = new Headers({ "x-real-ip": "198.51.100.1" });
    expect(await forwardedForHeader()).toEqual({ "x-forwarded-for": "198.51.100.1" });
  });

  it("sem cabeçalho de proxy não envia nada", async () => {
    expect(await forwardedForHeader()).toEqual({});
  });

  it("ignora outros cabeçalhos (ex.: forwarded, x-client-ip)", async () => {
    incoming.value = new Headers({ forwarded: "for=1.1.1.1", "x-client-ip": "2.2.2.2" });
    expect(await forwardedForHeader()).toEqual({});
  });
});
