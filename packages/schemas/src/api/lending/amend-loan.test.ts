import { describe, expect, it } from "vitest";
import { amendLoanRequest, loanAmendmentResponse } from "./amend-loan";

// ADR-0022: edição de contrato ativo sem pagamento.
describe("amendLoanRequest (ADR-0022)", () => {
  it("accepts the draft fields plus person, disbursement date and account", () => {
    const body = {
      personId: "01970000-0000-7000-8000-000000000001",
      principalCents: 480000,
      disbursedAt: "2026-11-10",
      accountId: "01970000-0000-7000-8000-000000000003",
    };
    expect(amendLoanRequest.parse(body)).toEqual(body);
  });

  it("rejects SINGLE_PAYMENT with more than one installment and unknown keys", () => {
    expect(amendLoanRequest.safeParse({ type: "SINGLE_PAYMENT", installmentCount: 3 }).success).toBe(false);
    expect(amendLoanRequest.safeParse({ type: "SINGLE_PAYMENT", installmentCount: 1 }).success).toBe(true);
    expect(amendLoanRequest.safeParse({ status: "DRAFT" }).success).toBe(false);
  });
});

describe("loanAmendmentResponse (ADR-0022)", () => {
  const blocked = { allowed: false, block: "HAS_PAYMENTS", detail: "Tem pagamento.", accountId: null };

  it("accepts a blocked answer with its reason", () => {
    expect(loanAmendmentResponse.parse(blocked)).toEqual(blocked);
  });

  it("rejects allowed with a reason and blocked without one", () => {
    expect(loanAmendmentResponse.safeParse({ ...blocked, allowed: true }).success).toBe(false);
    expect(loanAmendmentResponse.safeParse({ ...blocked, block: null, detail: null }).success).toBe(false);
    expect(loanAmendmentResponse.safeParse({ ...blocked, detail: null }).success).toBe(false);
  });
});
