import { describe, expect, it } from "vitest";
import { amendBlockOf, type AmendFacts } from "./loan-amendment";

// ADR-0021: contrato ACTIVE só é editado sem origem, sem sucessor, sem pagamento e sem cobrança Pix.
const free: AmendFacts = {
  status: "ACTIVE",
  originLoanId: null,
  successorCount: 0,
  paymentCount: 0,
  pixChargeCount: 0,
};

describe("amendBlockOf (ADR-0021)", () => {
  it("allows an ACTIVE loan with no history", () => {
    expect(amendBlockOf(free)).toBeNull();
  });

  it.each(["DRAFT", "PAID_OFF", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF", "CANCELLED"] as const)(
    "blocks status %s as NOT_ACTIVE",
    (status) => {
      expect(amendBlockOf({ ...free, status })).toBe("NOT_ACTIVE");
    },
  );

  it("blocks a loan born from renewal or renegotiation", () => {
    expect(amendBlockOf({ ...free, originLoanId: "01970000-0000-7000-8000-000000000001" })).toBe("FROM_ROLLOVER");
  });

  it("blocks a loan that is the origin of another one", () => {
    expect(amendBlockOf({ ...free, successorCount: 1 })).toBe("HAS_SUCCESSOR");
  });

  it("blocks a loan with any payment", () => {
    expect(amendBlockOf({ ...free, paymentCount: 1 })).toBe("HAS_PAYMENTS");
  });

  it("blocks a loan with a portal Pix charge", () => {
    expect(amendBlockOf({ ...free, pixChargeCount: 1 })).toBe("HAS_PIX_CHARGES");
  });

  it("reports the first reason in the documented order", () => {
    const all: AmendFacts = {
      status: "PAID_OFF",
      originLoanId: "01970000-0000-7000-8000-000000000001",
      successorCount: 1,
      paymentCount: 1,
      pixChargeCount: 1,
    };
    expect(amendBlockOf(all)).toBe("NOT_ACTIVE");
    expect(amendBlockOf({ ...all, status: "ACTIVE" })).toBe("FROM_ROLLOVER");
    expect(amendBlockOf({ ...all, status: "ACTIVE", originLoanId: null })).toBe("HAS_SUCCESSOR");
    expect(amendBlockOf({ ...all, status: "ACTIVE", originLoanId: null, successorCount: 0 })).toBe("HAS_PAYMENTS");
  });
});
