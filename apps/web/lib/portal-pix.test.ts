import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/lib/api/problem";
import { portalTexts } from "@/lib/portal-texts";
import { toPortalPixError } from "./portal-pix";

function problem(status: number, code: "PIX_CHARGE_EXPIRED" | "PAYMENT_ALREADY_NOTIFIED" | "NOT_FOUND"): ApiProblem {
  return new ApiProblem(status, { title: "Erro", status, detail: "x", code });
}

describe("toPortalPixError", () => {
  const t = portalTexts.detail.pix;

  it("expirada volta para as opções e já avisado explica sem presumir o estado", () => {
    expect(toPortalPixError(problem(409, "PIX_CHARGE_EXPIRED"))).toMatchObject({
      expired: true,
      message: t.errors.PIX_CHARGE_EXPIRED,
    });
    expect(toPortalPixError(problem(409, "PAYMENT_ALREADY_NOTIFIED"))).toMatchObject({
      alreadyNotified: true,
      message: t.errors.PAYMENT_ALREADY_NOTIFIED,
    });
  });

  it("limite e erro desconhecido ganham texto simples, sem detalhe da API", () => {
    expect(toPortalPixError(problem(429, "NOT_FOUND")).message).toBe(t.errors.TOO_MANY_REQUESTS);
    expect(toPortalPixError(new Error("boom")).message).toBe(t.errors.generic);
  });
});
