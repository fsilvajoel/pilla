// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const incoming = vi.hoisted(() => ({ value: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(incoming.value) }));

import { forwardedForHeader, trustedClientIpHeader } from "./forwarded-for";

beforeEach(() => {
  incoming.value = new Headers();
  vi.stubEnv("PILLA_TRUST_CF_CONNECTING_IP", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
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

describe("com PILLA_TRUST_CF_CONNECTING_IP=true", () => {
  beforeEach(() => {
    vi.stubEnv("PILLA_TRUST_CF_CONNECTING_IP", "true");
  });

  it.each(["203.0.113.9", "2001:db8::1"])("repassa só o cf-connecting-ip %s e descarta o do cliente", async (ip) => {
    incoming.value = new Headers({
      "cf-connecting-ip": ip,
      "x-forwarded-for": "198.51.100.66",
      "x-real-ip": "198.51.100.67",
    });
    expect(await forwardedForHeader()).toEqual({ "x-forwarded-for": ip });
    expect(await trustedClientIpHeader()).toEqual({ "x-forwarded-for": ip });
  });

  it.each(["evil", "203.0.113.9, 198.51.100.66", "", "fe80::1%eth0"])(
    "não repassa nada quando cf-connecting-ip é %j",
    async (value) => {
      incoming.value = new Headers({ "cf-connecting-ip": value, "x-forwarded-for": "198.51.100.66" });
      expect(await forwardedForHeader()).toEqual({});
    },
  );

  it("sem cf-connecting-ip não usa x-forwarded-for nem x-real-ip", async () => {
    incoming.value = new Headers({ "x-forwarded-for": "198.51.100.66", "x-real-ip": "198.51.100.67" });
    expect(await forwardedForHeader()).toEqual({});
  });
});

describe("com o opt-in desligado", () => {
  it("ignora cf-connecting-ip", async () => {
    incoming.value = new Headers({ "cf-connecting-ip": "203.0.113.9" });
    expect(await forwardedForHeader()).toEqual({});
  });

  it("trustedClientIpHeader não envia nada", async () => {
    incoming.value = new Headers({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.66" });
    expect(await trustedClientIpHeader()).toEqual({});
  });
});
