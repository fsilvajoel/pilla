import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/portal", () => ({ PORTAL_COOKIE: "pilla_portal" }));

import { GET } from "./route";

describe("GET /portal/sessao-vencida (E15-F05A, sessão vencida)", () => {
  it("apaga o cookie vencido e volta à entrada com o aviso, para o cabeçalho não mostrar o Sair", () => {
    const res = GET();
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/portal?sessao=vencida");
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("pilla_portal=;");
    expect(setCookie).toContain("Path=/portal");
    expect(setCookie.toLowerCase()).toMatch(/max-age=0|expires=thu, 01 jan 1970/);
  });
});
