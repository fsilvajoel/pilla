import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiProblem } from "@/lib/api/problem";
import { portalTexts } from "@/lib/portal-texts";
import { createPixChargeAction } from "./pix-actions";

const api = vi.hoisted(() => ({
  getPortalLoans: vi.fn(),
  createPortalPixCharge: vi.fn(),
  notifyPortalPixCharge: vi.fn(),
  PORTAL_COOKIE: "portal",
  PORTAL_EXPIRED_PATH: "/portal/sessao-vencida",
}));
vi.mock("@/lib/api/portal", () => api);
vi.mock("next/headers", () => ({ cookies: () => Promise.resolve({ get: () => ({ value: "sessao" }) }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string): never => {
    throw new Error(`redirect:${path}`);
  },
}));

describe("createPixChargeAction", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-02T15:00:00Z") });
    api.createPortalPixCharge.mockResolvedValue({ id: "cobranca" });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("atraso de 5 dias em outro contrato recusa sem gerar cobrança", async () => {
    api.getPortalLoans.mockResolvedValue({ items: [{ nextDueDate: "2027-01-10" }, { nextDueDate: "2026-11-27" }] });
    expect(await createPixChargeAction("contrato", "NEXT_INSTALLMENT")).toMatchObject({
      ok: false,
      message: portalTexts.detail.pix.blocked,
    });
    expect(api.createPortalPixCharge).not.toHaveBeenCalled();
  });

  it("atraso de 4 dias gera a cobrança do contrato pedido", async () => {
    api.getPortalLoans.mockResolvedValue({ items: [{ nextDueDate: "2026-11-28" }] });
    expect(await createPixChargeAction("contrato", "NEXT_INSTALLMENT")).toEqual({ ok: true, data: { id: "cobranca" } });
    expect(api.createPortalPixCharge).toHaveBeenCalledWith("sessao", "contrato", "NEXT_INSTALLMENT", undefined);
  });

  it("manda o valor do reforço ao servidor", async () => {
    api.getPortalLoans.mockResolvedValue({ items: [{ nextDueDate: "2027-01-10" }] });
    await createPixChargeAction("contrato", "PREPAYMENT", 50000);
    expect(api.createPortalPixCharge).toHaveBeenCalledWith("sessao", "contrato", "PREPAYMENT", 50000);
  });

  it("falha ao consultar os contratos não gera cobrança; sessão vencida volta ao acesso", async () => {
    api.getPortalLoans.mockRejectedValueOnce(new Error("fora do ar"));
    expect(await createPixChargeAction("contrato", "NEXT_INSTALLMENT")).toMatchObject({ ok: false });
    api.getPortalLoans.mockRejectedValueOnce(
      new ApiProblem(401, { title: "Erro", status: 401, detail: "x", code: "NOT_FOUND" }),
    );
    await expect(createPixChargeAction("contrato", "NEXT_INSTALLMENT")).rejects.toThrow(
      "redirect:/portal/sessao-vencida",
    );
    expect(api.createPortalPixCharge).not.toHaveBeenCalled();
  });
});
