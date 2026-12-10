import { describe, expect, it } from "vitest";
import { cancelLoanRequest, loanCancellationResponse } from "./cancel-loan";

const id = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;

describe("cancelLoanRequest (ADR-0025)", () => {
  it("accepts a useful reason and trims it", () => {
    expect(cancelLoanRequest.parse({ reason: "  cadastro duplicado  " })).toEqual({ reason: "cadastro duplicado" });
  });

  it("rejects a blank, a missing reason and an unknown key", () => {
    expect(cancelLoanRequest.safeParse({ reason: "  " }).success).toBe(false);
    expect(cancelLoanRequest.safeParse({}).success).toBe(false);
    expect(cancelLoanRequest.safeParse({ reason: "x", extra: 1 }).success).toBe(false);
  });
});

describe("loanCancellationResponse (ADR-0025)", () => {
  const preview = {
    allowed: true,
    block: null,
    detail: null,
    payments: [{ id: id(1), paidAt: "2026-09-10", amountCents: 100000, status: "CONFIRMED" }],
    ledgerEntries: [
      { accountId: id(2), type: "DISBURSEMENT", component: "PRINCIPAL", amountCents: -300000, entryDate: "2026-08-10" },
    ],
    disbursement: { accountId: id(2), principalCents: 300000 },
  };

  it("accepts an allowed preview", () => {
    expect(loanCancellationResponse.safeParse(preview).success).toBe(true);
  });

  it("accepts a blocked preview with block and detail", () => {
    const blocked = { ...preview, allowed: false, block: "HAS_SUCCESSOR", detail: "Tem sucessor." };
    expect(loanCancellationResponse.safeParse(blocked).success).toBe(true);
  });

  it("rejects allowed with a block, and blocked without one", () => {
    expect(loanCancellationResponse.safeParse({ ...preview, block: "HAS_SUCCESSOR", detail: "x" }).success).toBe(false);
    expect(loanCancellationResponse.safeParse({ ...preview, allowed: false }).success).toBe(false);
  });
});
