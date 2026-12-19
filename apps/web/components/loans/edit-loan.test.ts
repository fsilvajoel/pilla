import { describe, expect, it } from "vitest";
import type { LoanDetailResponse } from "@pilla/schemas";
import { updateLoanRequest } from "@pilla/schemas";
import { editLoanFormDefaults, presetOfFrequency, toAmendLoanRequest, toUpdateLoanRequest } from "./edit-loan";

const loan = {
  principalCents: 500000,
  monthlyInterestRateBps: 633,
  installmentAmountCents: null,
  installmentCount: 6,
  frequency: { unit: "DAY", interval: 15 },
  firstDueDate: "2026-12-20",
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 0,
} as LoanDetailResponse;

describe("edit loan form", () => {
  it("C2 (A1, E10-F12): fills the form from the loan detail", () => {
    const values = editLoanFormDefaults(loan);
    expect(values).toMatchObject({
      monthlyRate: "6,33",
      installmentCount: "6",
      frequency: "BIWEEKLY",
      lateFee: "2,00",
    });
    expect(values.internalNotes).toBe("");
  });

  it("C3 (A2, E10-F12): round-trips the defaults into a PATCH body without type, person or empty notes", () => {
    expect(toUpdateLoanRequest(editLoanFormDefaults(loan), "INSTALLMENT")).toEqual({
      principalCents: 500000,
      monthlyInterestRateBps: 633,
      installmentCount: 6,
      frequency: { unit: "DAY", interval: 15 },
      firstDueDate: "2026-12-20",
      lateFeeBps: 200,
      lateInterestMonthlyBps: 100,
      gracePeriodDays: 0,
    });
  });

  it("C1 (A6, E10-F12): omits installmentCount for SINGLE_PAYMENT and sends typed notes", () => {
    const body = toUpdateLoanRequest(
      { ...editLoanFormDefaults(loan), installmentCount: "1", internalNotes: "obs" },
      "SINGLE_PAYMENT",
    );
    expect(body.installmentCount).toBeUndefined();
    expect(body.internalNotes).toBe("obs");
  });

  it("C2 (A1, E10-F12): falls back to MONTHLY for an unknown frequency", () => {
    expect(presetOfFrequency({ unit: "DAY", interval: 3 })).toBe("MONTHLY");
  });

  it("C1 (A6, E10-F12): converts reais with comma and thousands to cents and rates to bps", () => {
    const values = { ...editLoanFormDefaults(loan), amount: "12.345,67", monthlyRate: "0,01", lateFee: "0,00" };
    const body = toUpdateLoanRequest(values, "INSTALLMENT");
    expect(body.principalCents).toBe(1234567);
    expect(body.monthlyInterestRateBps).toBe(1);
    expect(body.lateFeeBps).toBe(0);
  });

  it("C1 (A6, E10-F12): refuses a zero amount, text and a rate outside the format", () => {
    const base = editLoanFormDefaults(loan);
    expect(() => toUpdateLoanRequest({ ...base, amount: "0,00" }, "INSTALLMENT")).toThrow();
    expect(() => toUpdateLoanRequest({ ...base, amount: "abc" }, "INSTALLMENT")).toThrow();
    expect(() => toUpdateLoanRequest({ ...base, monthlyRate: "6,333" }, "INSTALLMENT")).toThrow();
    expect(() => toUpdateLoanRequest({ ...base, installmentCount: "2,5" }, "INSTALLMENT")).toThrow();
  });

  it("DEF-021: accepts values typed without decimals, like the new loan form", () => {
    const values = {
      ...editLoanFormDefaults(loan),
      amount: "1000",
      monthlyRate: "6",
      lateFee: "2",
      lateInterest: "1.5",
    };
    const body = toUpdateLoanRequest(values, "INSTALLMENT");
    expect(body.principalCents).toBe(100000);
    expect(body.monthlyInterestRateBps).toBe(600);
    expect(body.lateFeeBps).toBe(200);
    expect(body.lateInterestMonthlyBps).toBe(150);
  });

  it("C3 (A2, E10-F12): the body has only keys of updateLoanRequest, with no personId", () => {
    const body = toUpdateLoanRequest({ ...editLoanFormDefaults(loan), internalNotes: "obs" }, "INSTALLMENT");
    const allowed = Object.keys(updateLoanRequest.shape);
    expect(Object.keys(body).every((key) => allowed.includes(key))).toBe(true);
    expect(allowed).not.toContain("personId");
    expect(body).not.toHaveProperty("personId");
  });
});

describe("amend loan form (ADR-0022)", () => {
  const ACCOUNT = "01890a5d-ac96-774b-bcce-b302099a8057";
  const OTHER = "01890a5d-ac96-774b-bcce-b302099a8058";
  const current = { accountId: ACCOUNT, disbursedAt: "2026-11-20" };

  it("sends the draft fields plus the disbursement date, and the account and person only when they change", () => {
    const body = toAmendLoanRequest(editLoanFormDefaults(loan), "INSTALLMENT", current, {
      personId: null,
      accountId: ACCOUNT,
      disbursedAt: "2026-11-20",
    });
    expect(body).toEqual({
      ...toUpdateLoanRequest(editLoanFormDefaults(loan), "INSTALLMENT"),
      disbursedAt: "2026-11-20",
    });
  });

  it("adds a new person and a new account", () => {
    const body = toAmendLoanRequest(editLoanFormDefaults(loan), "INSTALLMENT", current, {
      personId: OTHER,
      accountId: OTHER,
      disbursedAt: "2026-11-21",
    });
    expect(body).toMatchObject({ personId: OTHER, accountId: OTHER, disbursedAt: "2026-11-21" });
  });

  it("rejects an invalid disbursement date", () => {
    expect(() =>
      toAmendLoanRequest(editLoanFormDefaults(loan), "INSTALLMENT", current, {
        personId: null,
        accountId: ACCOUNT,
        disbursedAt: "20/11/2026",
      }),
    ).toThrow();
  });
});

describe("edit loan form by installment amount", () => {
  const byInstallment = { ...loan, installmentAmountCents: 115000 } as LoanDetailResponse;

  it("fills the form in installment mode with the amount in reais", () => {
    expect(editLoanFormDefaults(byInstallment)).toMatchObject({
      pricing: "INSTALLMENT",
      installmentAmount: "1.150,00",
    });
    expect(editLoanFormDefaults(loan)).toMatchObject({ pricing: "RATE", installmentAmount: "" });
  });

  it("sends the installment amount and no rate", () => {
    const body = toUpdateLoanRequest(editLoanFormDefaults(byInstallment), "INSTALLMENT");
    expect(body.installmentAmountCents).toBe(115000);
    expect(body.monthlyInterestRateBps).toBeUndefined();
  });

  it("switching to rate sends the rate and no amount", () => {
    const body = toUpdateLoanRequest({ ...editLoanFormDefaults(byInstallment), pricing: "RATE" }, "INSTALLMENT");
    expect(body.installmentAmountCents).toBeUndefined();
    expect(body.monthlyInterestRateBps).toBe(633);
  });
});

describe("edit loan form: parcelado com reforços programados (RF-204)", () => {
  const scheduled = {
    ...loan,
    type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
    installmentCount: 6,
    fixedInstallmentCents: 200000,
    scheduledPrepaymentCents: 133000,
    prepaymentEveryPeriods: 2,
    prepaymentPositions: null,
    referenceRateBps: 1000,
    frequency: { unit: "MONTH", interval: 1 },
  } as unknown as LoanDetailResponse;

  it("fills the scheduled fields from the loan detail", () => {
    expect(editLoanFormDefaults(scheduled)).toMatchObject({
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      fixedInstallment: "2.000,00",
      prepaymentAmount: "1.330,00",
      prepaymentMode: "EVERY",
      prepaymentEvery: "2",
      prepaymentPositions: "",
      referenceRate: "10,00",
    });
  });

  it("turns a regular list into every-N", () => {
    const withPositions = { ...scheduled, prepaymentEveryPeriods: null, prepaymentPositions: [2, 4, 6] };
    expect(editLoanFormDefaults(withPositions as unknown as LoanDetailResponse)).toMatchObject({
      prepaymentMode: "EVERY",
      prepaymentEvery: "2",
      prepaymentPositions: "",
    });
  });

  it("keeps an irregular list as positions (screen only warns)", () => {
    const irregular = { ...scheduled, prepaymentEveryPeriods: null, prepaymentPositions: [1, 2, 5] };
    const values = editLoanFormDefaults(irregular);
    expect(values).toMatchObject({ prepaymentMode: "POSITIONS", prepaymentEvery: "", prepaymentPositions: "1, 2, 5" });
    expect(toUpdateLoanRequest(values, "INSTALLMENT_SCHEDULED_PREPAYMENT")).toMatchObject({
      prepaymentPositions: [1, 2, 5],
    });
  });

  it("round-trips the defaults into a PATCH body without rate or installment amount", () => {
    expect(toUpdateLoanRequest(editLoanFormDefaults(scheduled), "INSTALLMENT_SCHEDULED_PREPAYMENT")).toEqual({
      principalCents: 500000,
      installmentCount: 6,
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentEveryPeriods: 2,
      referenceRateBps: 1000,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
      lateFeeBps: 200,
      lateInterestMonthlyBps: 100,
      gracePeriodDays: 0,
    });
  });

  it("switches to explicit positions and sends only them", () => {
    const values = {
      ...editLoanFormDefaults(scheduled),
      fixedInstallment: "2.100,00",
      prepaymentMode: "POSITIONS" as const,
      prepaymentPositions: "6, 3",
    };
    const body = toUpdateLoanRequest(values, "INSTALLMENT_SCHEDULED_PREPAYMENT");
    expect(body).toMatchObject({ fixedInstallmentCents: 210000, prepaymentPositions: [3, 6] });
    expect(body.prepaymentEveryPeriods).toBeUndefined();
  });

  it("refuses positions beyond the installment count", () => {
    const values = {
      ...editLoanFormDefaults(scheduled),
      prepaymentMode: "POSITIONS" as const,
      prepaymentPositions: "7",
    };
    expect(() => toUpdateLoanRequest(values, "INSTALLMENT_SCHEDULED_PREPAYMENT")).toThrow();
  });
});
