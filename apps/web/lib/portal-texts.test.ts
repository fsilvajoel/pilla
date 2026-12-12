import { describe, expect, it } from "vitest";
import { portalTexts } from "./portal-texts";

describe("portalTexts", () => {
  it("monta as frases com valor", () => {
    expect(portalTexts.list.contract("L-0001")).toBe("Contrato L-0001");
    expect(portalTexts.balance.paidOfTotal("R$ 1,00", "R$ 5,00")).toBe("R$ 1,00 pagos de R$ 5,00");
    expect(portalTexts.balance.discountGranted("R$ 100,00")).toBe("Desconto na quitação R$ 100,00");
    expect(portalTexts.detail.lateCharges("R$ 1,00")).toContain("R$ 1,00");
  });

  it("cobre todas as situações e formas de pagamento do schema", () => {
    expect(Object.keys(portalTexts.situation).sort()).toEqual(["CURRENT", "OVERDUE", "PAID_OFF"]);
    expect(Object.keys(portalTexts.detail.method).sort()).toEqual(["BANK_TRANSFER", "BOLETO", "CASH", "PIX"]);
    expect(Object.keys(portalTexts.detail.installmentStatus)).toHaveLength(5);
  });
});
