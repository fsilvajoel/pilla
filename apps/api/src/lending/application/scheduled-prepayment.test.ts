import { describe, expect, it } from "vitest";
import type { SimulateLoanRequest } from "@pilla/schemas";
import { ProblemException } from "../../core/http/problem-exception";
import type { LoanRow } from "../infra/schema";
import {
  equivalentRateOf,
  positionsOf,
  scheduledFieldsOfRollover,
  scheduledTermsOfRollover,
  scheduledChangesOf,
  scheduledLinesOf,
  scheduledTermsOfRequest,
  scheduledTermsOfRow,
  type ScheduledTerms,
} from "./scheduled-prepayment";

const STAMP = new Date("2026-11-01T12:00:00Z");
const FREQUENCY = { unit: "MONTH", interval: 1 } as const;

// Caso do Joel (RFC-009): 10.000,00 em 6 parcelas fixas de 2.000,00 e reforço de 1.330,00 nas posições 2, 4 e 6.
const JOEL: ScheduledTerms = {
  principalCents: 1000000,
  fixedInstallmentCents: 200000,
  installmentCount: 6,
  scheduledPrepaymentCents: 133000,
  prepaymentEveryPeriods: 2,
  prepaymentPositions: null,
};

function draft(overrides: Partial<LoanRow> = {}): LoanRow {
  return {
    id: "01970000-0000-7000-8000-0000000000a1",
    loanNumber: "2026-0001",
    personId: "01970000-0000-7000-8000-0000000000c1",
    type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
    status: "DRAFT",
    principalCents: 1000000,
    monthlyInterestRateBps: 998,
    installmentAmountCents: null,
    installmentCount: 6,
    fixedInstallmentCents: 200000,
    interestBase: null,
    scheduledPrepaymentCents: 133000,
    prepaymentEveryPeriods: 2,
    prepaymentPositions: null,
    equivalentRateBps: 998,
    referenceRateBps: null,
    frequencyUnit: "MONTH",
    frequencyInterval: 1,
    firstDueDate: "2026-12-20",
    contractedAt: "2026-11-01",
    disbursedAt: null,
    accountId: null,
    originLoanId: null,
    originType: null,
    capitalizedAmountCents: 0,
    lateFeeBps: 500,
    lateInterestMonthlyBps: 100,
    gracePeriodDays: 5,
    roundingStepCents: 1,
    writeOffReason: null,
    cancelReason: null,
    internalNotes: null,
    statusChangedAt: STAMP,
    createdAt: STAMP,
    updatedAt: STAMP,
    version: 1,
    ...overrides,
  };
}

function fieldOf(action: () => unknown): string | undefined {
  try {
    action();
  } catch (error) {
    if (error instanceof ProblemException) return JSON.stringify(error.errors ?? error.detail);
    throw error;
  }
  return undefined;
}

describe("scheduled-prepayment (RFC-009)", () => {
  it("reads the terms of a stored contract and refuses an incomplete one", () => {
    expect(scheduledTermsOfRow(draft())).toEqual(JOEL);
    expect(() => scheduledTermsOfRow(draft({ fixedInstallmentCents: null }))).toThrow(ProblemException);
    expect(() => scheduledTermsOfRow(draft({ installmentCount: null }))).toThrow(ProblemException);
    expect(() => scheduledTermsOfRow(draft({ scheduledPrepaymentCents: null }))).toThrow(ProblemException);
  });

  it("reads the terms of a request and refuses one without the scheduled fields", () => {
    const request: SimulateLoanRequest = {
      type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
      principalCents: 1000000,
      installmentCount: 6,
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentPositions: [2, 4, 6],
      frequency: FREQUENCY,
      firstDueDate: "2026-12-20",
    };
    expect(scheduledTermsOfRequest(request)).toEqual({
      ...JOEL,
      prepaymentEveryPeriods: null,
      prepaymentPositions: [2, 4, 6],
    });
    expect(fieldOf(() => scheduledTermsOfRequest({ ...request, installmentCount: undefined }))).toContain("type");
  });

  it("builds the renegotiation terms on the open balance and refuses missing or inconsistent fields", () => {
    const request = {
      installmentCount: 6,
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentPositions: [2, 4, 6],
      referenceRateBps: 900,
    };
    const terms = scheduledTermsOfRollover(request, 1000000);
    expect(terms).toEqual({ ...JOEL, prepaymentEveryPeriods: null, prepaymentPositions: [2, 4, 6] });
    expect(scheduledFieldsOfRollover(request, terms)).toEqual({
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentPositions: [2, 4, 6],
      referenceRateBps: 900,
    });
    const every = {
      ...request,
      prepaymentPositions: undefined,
      prepaymentEveryPeriods: 2,
      referenceRateBps: undefined,
    };
    expect(scheduledFieldsOfRollover(every, scheduledTermsOfRollover(every, 1000000))).toEqual({
      fixedInstallmentCents: 200000,
      scheduledPrepaymentCents: 133000,
      prepaymentEveryPeriods: 2,
    });
    expect(fieldOf(() => scheduledTermsOfRollover({ ...request, installmentCount: undefined }, 1000000))).toContain(
      "type",
    );
    expect(fieldOf(() => scheduledTermsOfRollover(request, 99999999))).toContain("type");
  });

  it("sorts explicit positions, expands the periodicity and refuses one that falls on no installment", () => {
    expect(positionsOf({ ...JOEL, prepaymentEveryPeriods: null, prepaymentPositions: [6, 2, 4] })).toEqual([2, 4, 6]);
    expect(positionsOf(JOEL)).toEqual([2, 4, 6]);
    expect(fieldOf(() => positionsOf({ ...JOEL, prepaymentEveryPeriods: 9 }))).toContain("prepaymentEveryPeriods");
    expect(() => positionsOf({ ...JOEL, prepaymentEveryPeriods: null })).toThrow();
  });

  it("computes the equivalent rate and maps an engine error to the fixed installment field", () => {
    expect(equivalentRateOf(JOEL)).toBe(998);
    expect(fieldOf(() => equivalentRateOf({ ...JOEL, fixedInstallmentCents: 1 }))).toContain("fixedInstallmentCents");
  });

  it("joins the due dates to the engine rows and refuses a first due date not after the disbursement", () => {
    const { lines } = scheduledLinesOf(JOEL, {
      firstDueDate: "2026-12-20",
      frequency: FREQUENCY,
      disbursementDate: "2026-11-20",
    });
    expect(lines.map((l) => l.dueDate)).toEqual([
      "2026-12-20",
      "2027-01-20",
      "2027-02-20",
      "2027-03-20",
      "2027-04-20",
      "2027-05-20",
    ]);
    expect(lines.map((l) => l.totalCents)).toEqual([200000, 333000, 200000, 333000, 200000, 333000]);
    expect(
      fieldOf(() =>
        scheduledLinesOf(JOEL, { firstDueDate: "2026-12-20", frequency: FREQUENCY, disbursementDate: "2026-12-20" }),
      ),
    ).toContain("firstDueDate");
  });

  describe("scheduledChangesOf (edição de rascunho)", () => {
    it("recalculates the rate and keeps the stored periodicity when the request does not touch it", () => {
      const changes = scheduledChangesOf(draft(), { principalCents: 1000000 });
      expect(changes).toMatchObject({
        equivalentRateBps: 998,
        monthlyInterestRateBps: 998,
        prepaymentEveryPeriods: 2,
        prepaymentPositions: null,
        installmentAmountCents: null,
      });
    });

    it("keeps stored explicit positions and stores a new reference rate", () => {
      const stored = draft({ prepaymentEveryPeriods: null, prepaymentPositions: [2, 4, 6] });
      expect(scheduledChangesOf(stored, { referenceRateBps: 1000 })).toMatchObject({
        prepaymentEveryPeriods: null,
        prepaymentPositions: [2, 4, 6],
        referenceRateBps: 1000,
      });
    });

    it("swaps periodicity for positions and positions for periodicity", () => {
      expect(scheduledChangesOf(draft(), { prepaymentPositions: [6], scheduledPrepaymentCents: 399000 })).toMatchObject(
        {
          prepaymentEveryPeriods: null,
          prepaymentPositions: [6],
        },
      );
      const stored = draft({
        prepaymentEveryPeriods: null,
        prepaymentPositions: [6],
        scheduledPrepaymentCents: 399000,
      });
      expect(scheduledChangesOf(stored, { prepaymentEveryPeriods: 2, scheduledPrepaymentCents: 133000 })).toMatchObject(
        {
          prepaymentEveryPeriods: 2,
          prepaymentPositions: null,
        },
      );
    });

    it("refuses both periodicity and positions in the same request", () => {
      expect(
        fieldOf(() => scheduledChangesOf(draft(), { prepaymentEveryPeriods: 2, prepaymentPositions: [2] })),
      ).toContain("scheduledPrepaymentCents");
    });

    it("refuses an edit whose total does not pass the principal", () => {
      expect(fieldOf(() => scheduledChangesOf(draft(), { principalCents: 5000000 }))).toContain(
        "scheduledPrepaymentCents",
      );
    });

    it("takes the scheduled fields of a draft of another type when the request switches to this type", () => {
      const other = draft({
        type: "INSTALLMENT",
        fixedInstallmentCents: null,
        installmentCount: 4,
        scheduledPrepaymentCents: null,
        prepaymentEveryPeriods: null,
        equivalentRateBps: null,
      });
      expect(
        scheduledChangesOf(other, {
          type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
          installmentCount: 6,
          fixedInstallmentCents: 200000,
          scheduledPrepaymentCents: 133000,
          prepaymentEveryPeriods: 2,
        }),
      ).toMatchObject({ equivalentRateBps: 998, fixedInstallmentCents: 200000 });
    });

    it("refuses a switch to this type that leaves the scheduled fields out", () => {
      const other = draft({
        type: "INSTALLMENT",
        fixedInstallmentCents: null,
        installmentCount: null,
        scheduledPrepaymentCents: null,
        prepaymentEveryPeriods: null,
        equivalentRateBps: null,
      });
      expect(fieldOf(() => scheduledChangesOf(other, { type: "INSTALLMENT_SCHEDULED_PREPAYMENT" }))).toContain(
        "scheduledPrepaymentCents",
      );
    });

    it("refuses a rate, installment amount or base in this type", () => {
      for (const field of ["monthlyInterestRateBps", "installmentAmountCents", "interestBase"] as const) {
        const value = field === "interestBase" ? "BASE_DEBT" : 1000;
        expect(fieldOf(() => scheduledChangesOf(draft(), { [field]: value }))).toContain(field);
      }
    });

    it("clears the scheduled fields when switching away, and ignores a draft that never had them", () => {
      expect(scheduledChangesOf(draft(), { type: "INSTALLMENT", monthlyInterestRateBps: 1000 })).toEqual({
        fixedInstallmentCents: null,
        scheduledPrepaymentCents: null,
        prepaymentEveryPeriods: null,
        prepaymentPositions: null,
        equivalentRateBps: null,
        referenceRateBps: null,
      });
      const plain = draft({ type: "INSTALLMENT", scheduledPrepaymentCents: null, prepaymentEveryPeriods: null });
      expect(scheduledChangesOf(plain, { principalCents: 5000 })).toEqual({});
    });

    it("refuses scheduled fields in another type", () => {
      const plain = draft({ type: "INSTALLMENT", scheduledPrepaymentCents: null, prepaymentEveryPeriods: null });
      expect(fieldOf(() => scheduledChangesOf(plain, { referenceRateBps: 1000 }))).toContain("referenceRateBps");
    });
  });
});
