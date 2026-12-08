import type { IncomingHttpHeaders } from "node:http";
import type { Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp, type ClientRequest } from "./client-ip";

// IP do cliente (E14 D7): X-Forwarded-For só vale quando a conexão vem do loopback.
function requestFrom(remoteAddress: string | undefined, headers: IncomingHttpHeaders = {}): ClientRequest {
  const socket = { remoteAddress } as Socket;
  return { headers, socket };
}

describe("clientIp", () => {
  it.each(["127.0.0.1", "::1", "::ffff:127.0.0.1"])(
    "from loopback %s takes the first X-Forwarded-For address",
    (lo) => {
      expect(clientIp(requestFrom(lo, { "x-forwarded-for": " 203.0.113.9 , 10.0.0.1" }))).toBe("203.0.113.9");
    },
  );

  it("joins a repeated X-Forwarded-For header and takes the first address", () => {
    const headers = { "x-forwarded-for": ["2001:db8::1", "10.0.0.1"] } as unknown as IncomingHttpHeaders;
    expect(clientIp(requestFrom("127.0.0.1", headers))).toBe("2001:db8::1");
  });

  it("from loopback without the header gives the connection address", () => {
    expect(clientIp(requestFrom("127.0.0.1"))).toBe("127.0.0.1");
  });

  it("from loopback with a header that is not an IP gives the connection address", () => {
    expect(clientIp(requestFrom("::1", { "x-forwarded-for": "evil, 203.0.113.9" }))).toBe("::1");
  });

  it("ignores X-Forwarded-For when the connection is not loopback", () => {
    expect(clientIp(requestFrom("198.51.100.4", { "x-forwarded-for": "203.0.113.9" }))).toBe("198.51.100.4");
  });

  it("without a connection address gives 0.0.0.0", () => {
    expect(clientIp(requestFrom(undefined, { "x-forwarded-for": "203.0.113.9" }))).toBe("0.0.0.0");
  });
});

// Atrás do Cloudflare Tunnel (PILLA_TRUST_CF_CONNECTING_IP): o web, em outro container, envia um único IP validado.
describe("clientIp with the web server trusted", () => {
  const forwarded = { "x-forwarded-for": "203.0.113.9" };

  it.each(["127.0.0.1", "::1", "10.1.2.3", "172.18.0.4", "192.168.0.9", "::ffff:10.1.2.3", "fd00::4"])(
    "from the internal address %s takes the forwarded IP",
    (peer) => {
      expect(clientIp(requestFrom(peer, forwarded), true)).toBe("203.0.113.9");
    },
  );

  it("accepts an IPv6 client", () => {
    expect(clientIp(requestFrom("10.1.2.3", { "x-forwarded-for": "2001:db8::1" }), true)).toBe("2001:db8::1");
  });

  it.each(["198.51.100.4", "172.32.0.1", "::ffff:198.51.100.4", "2001:db8::4"])(
    "ignores the header from the public address %s",
    (peer) => {
      expect(clientIp(requestFrom(peer, forwarded), true)).toBe(peer);
    },
  );

  it.each(["203.0.113.9, 10.0.0.1", "evil", "", "fe80::1%eth0"])(
    "falls back to the connection address when the header is %j",
    (value) => {
      expect(clientIp(requestFrom("10.1.2.3", { "x-forwarded-for": value }), true)).toBe("10.1.2.3");
    },
  );

  it("without the header gives the connection address", () => {
    expect(clientIp(requestFrom("10.1.2.3"), true)).toBe("10.1.2.3");
  });

  it("without a connection address gives 0.0.0.0", () => {
    expect(clientIp(requestFrom(undefined, forwarded), true)).toBe("0.0.0.0");
  });
});

describe("clientIp opt-in by environment", () => {
  const request = requestFrom("10.1.2.3", { "x-forwarded-for": "203.0.113.9" });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(["", "false", "1", "TRUE"])("is off when PILLA_TRUST_CF_CONNECTING_IP is %j", (value) => {
    vi.stubEnv("PILLA_TRUST_CF_CONNECTING_IP", value);
    expect(clientIp(request)).toBe("10.1.2.3");
  });

  it('is on only with "true"', () => {
    vi.stubEnv("PILLA_TRUST_CF_CONNECTING_IP", "true");
    expect(clientIp(request)).toBe("203.0.113.9");
  });
});
