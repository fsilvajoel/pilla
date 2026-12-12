import { describe, expect, it } from "vitest";
import {
  pixChargeOptionSchema,
  pixChargeRequest,
  pixChargeResponse,
  pixNoticeResponse,
  portalPixOptionsResponse,
} from "./portal-pix";

// E18-F01 (A5), ADR-0018 D1: contratos do Pix no portal.
const id = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

describe("pixChargeOptionSchema", () => {
  it.each(["NEXT_INSTALLMENT", "OVERDUE_TOTAL"])("accepts %s", (option) => {
    expect(pixChargeOptionSchema.safeParse(option).success).toBe(true);
  });
  it.each(["next_installment", "PAYOFF", "", 1, null])("refuses %j", (option) => {
    expect(pixChargeOptionSchema.safeParse(option).success).toBe(false);
  });
});

describe("pixChargeRequest", () => {
  it("accepts exactly an option", () => {
    expect(pixChargeRequest.safeParse({ option: "OVERDUE_TOTAL" }).success).toBe(true);
  });
  it.each([
    ["no option", {}],
    ["an invalid option", { option: "ALL" }],
    ["an extra amount", { option: "NEXT_INSTALLMENT", amountCents: 100 }],
  ])("refuses %s", (_label, body) => {
    expect(pixChargeRequest.safeParse(body).success).toBe(false);
  });
});

describe("portalPixOptionsResponse", () => {
  it("accepts options and the pending notice flag", () => {
    const body = {
      options: [{ option: "NEXT_INSTALLMENT", amountCents: 12000, installmentNumbers: [3] }],
      pendingNotice: false,
      prepayment: null,
    };
    expect(portalPixOptionsResponse.safeParse(body).success).toBe(true);
  });
  it("accepts an empty list of options", () => {
    expect(portalPixOptionsResponse.safeParse({ options: [], pendingNotice: true, prepayment: null }).success).toBe(
      true,
    );
  });
  it.each([
    ["a missing flag", { options: [], prepayment: null }],
    ["a missing prepayment range", { options: [], pendingNotice: false }],
    [
      "a zero amount",
      { options: [{ option: "OVERDUE_TOTAL", amountCents: 0, installmentNumbers: [1, 2] }], pendingNotice: false },
    ],
    [
      "an item without installments",
      { options: [{ option: "OVERDUE_TOTAL", amountCents: 5, installmentNumbers: [] }], pendingNotice: false },
    ],
    ["a pix key leaking", { options: [], pendingNotice: false, prepayment: null, key: "x" }],
  ])("refuses %s", (_label, body) => {
    expect(portalPixOptionsResponse.safeParse(body).success).toBe(false);
  });
});

describe("pixChargeResponse", () => {
  const valid = {
    id,
    option: "NEXT_INSTALLMENT",
    amountCents: 12000,
    txid: "PL0A1B2C3D4E5F",
    brCode: "000201...6304ABCD",
    chargeDate: "2026-11-28",
  };
  it("accepts a full charge", () => {
    expect(pixChargeResponse.safeParse(valid).success).toBe(true);
  });
  it.each([
    ["a bad txid", { ...valid, txid: "pl-1" }],
    ["a bad date", { ...valid, chargeDate: "28/11/2026" }],
    ["an empty brCode", { ...valid, brCode: "" }],
    ["an extra field", { ...valid, receiverKey: "x" }],
  ])("refuses %s", (_label, body) => {
    expect(pixChargeResponse.safeParse(body).success).toBe(false);
  });
});

describe("pixNoticeResponse", () => {
  it("accepts PENDING_REVIEW only", () => {
    expect(pixNoticeResponse.safeParse({ paymentId: id, status: "PENDING_REVIEW" }).success).toBe(true);
    expect(pixNoticeResponse.safeParse({ paymentId: id, status: "CONFIRMED" }).success).toBe(false);
  });
});
