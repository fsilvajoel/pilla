import { describe, expect, it } from "vitest";
import { securityHeaders } from "./security-headers";

const value = (key: string): string | undefined => securityHeaders.find((header) => header.key === key)?.value;

describe("securityHeaders", () => {
  it("impede enquadramento, adivinhação de tipo e vazamento de referência", () => {
    expect(value("X-Frame-Options")).toBe("DENY");
    expect(value("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(value("X-Content-Type-Options")).toBe("nosniff");
    expect(value("Referrer-Policy")).toBe("same-origin");
  });

  it("restringe base, objetos e destino de formulários", () => {
    const policy = value("Content-Security-Policy");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("form-action 'self'");
  });

  it("pede HTTPS e desliga câmera, microfone e localização", () => {
    expect(value("Strict-Transport-Security")).toBe("max-age=31536000");
    expect(value("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
  });
});
