import { describe, expect, it } from "vitest";
import { buildBrCode } from "./br-code";
import { StaticPixProvider, type PixProvider } from "./pix-provider";
import { txidFromUuid } from "./txid";

// ADR-0018 item 8: a geração fica atrás de uma porta.
describe("StaticPixProvider", () => {
  const chargeId = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
  const input = {
    chargeId,
    amountCents: 5000,
    receiver: { key: "chave@exemplo.com", name: "Maria Souza", city: null },
  };

  it("derives the txid from the charge id and builds the static BR Code", async () => {
    const provider: PixProvider = new StaticPixProvider();
    const charge = await provider.createCharge(input);
    expect(charge.txid).toBe(txidFromUuid(chargeId));
    expect(charge.brCode).toBe(
      buildBrCode({
        key: "chave@exemplo.com",
        receiverName: "Maria Souza",
        receiverCity: null,
        amountCents: 5000,
        txid: charge.txid,
      }),
    );
  });

  it("rejects when the data is invalid", async () => {
    await expect(new StaticPixProvider().createCharge({ ...input, amountCents: 0 })).rejects.toThrow();
  });
});
