import { describe, expect, it } from "vitest";
import { allocatePayment, bps, cents, isoDate, type InstallmentPayment, type OpenInstallment } from "@pilla/finance";
import type { ConfirmedAllocation } from "../../payments/public/confirmed-allocations";
import type { InstallmentRow, LoanRow } from "../infra/schema";
import { assessLoan } from "./loan-assessment";

const LOAN_ID = "01970000-0000-7000-8000-0000000000a1";
const STAMP = new Date("2026-09-01T12:00:00Z");
const DUES = ["2026-09-10", "2026-10-10", "2026-11-10", "2026-12-10"] as const;
const ids = DUES.map((_, index) => `01970000-0000-7000-8000-0000000000b${String(index + 1)}`);

// Caso real: R$ 3.000, 10% a.m., 4 x R$ 1.050 (principal 750 + juros 300), multa 5%, mora 1% a.m., carência 5 dias.
const loan: LoanRow = {
  id: LOAN_ID,
  loanNumber: "2026-0001",
  personId: "01970000-0000-7000-8000-0000000000c1",
  type: "INSTALLMENT",
  status: "ACTIVE",
  principalCents: 300000,
  monthlyInterestRateBps: 1000,
  installmentAmountCents: null,
  installmentCount: 4,
  fixedInstallmentCents: null,
  interestBase: null,
  scheduledPrepaymentCents: null,
  prepaymentEveryPeriods: null,
  prepaymentPositions: null,
  equivalentRateBps: null,
  referenceRateBps: null,
  frequencyUnit: "MONTH",
  frequencyInterval: 1,
  firstDueDate: "2026-09-10",
  contractedAt: "2026-09-01",
  disbursedAt: "2026-09-01",
  accountId: "01970000-0000-7000-8000-0000000000c2",
  originLoanId: null,
  originType: null,
  capitalizedAmountCents: 0,
  lateFeeBps: 500,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 5,
  roundingStepCents: 500,
  writeOffReason: null,
  cancelReason: null,
  internalNotes: null,
  statusChangedAt: STAMP,
  createdAt: STAMP,
  updatedAt: STAMP,
  version: 1,
};
const rows: InstallmentRow[] = DUES.map((dueDate, index) => ({
  id: ids[index] ?? "",
  loanId: LOAN_ID,
  number: index + 1,
  dueDate,
  principalCents: 75000,
  interestCents: 30000,
  totalCents: 105000,
  scheduledPrepaymentCents: null,
  createdAt: STAMP,
}));
const terms = {
  finePercent: bps(500n),
  lateInterestMonthlyRate: bps(100n),
  graceDays: 5,
  roundingStep: cents(500n),
};

/** Paga R$ 1.000 em cada data, alocando com o motor (mesmo caminho da confirmação). */
function payAll(dates: readonly string[]): ConfirmedAllocation[] {
  const history = DUES.map(() => [] as InstallmentPayment[]);
  for (const paidAt of dates) {
    const opens: OpenInstallment[] = rows.map((row, index) => {
      const done = history[index] ?? [];
      const sum = (pick: (p: InstallmentPayment) => bigint): bigint => done.reduce((total, p) => total + pick(p), 0n);
      return {
        number: row.number,
        dueDate: isoDate(row.dueDate),
        openPrincipal: cents(BigInt(row.principalCents) - sum((p) => p.principal)),
        openInterest: cents(BigInt(row.interestCents) - sum((p) => p.interest)),
        payments: done,
      };
    });
    for (const a of allocatePayment(cents(100000n), opens, terms, isoDate(paidAt))) {
      history[a.installmentNumber - 1]?.push({
        paidAt: isoDate(paidAt),
        lateCharges: a.lateCharges,
        interest: a.interest,
        principal: a.principal,
      });
    }
  }
  return history
    .map((done, index) => {
      const sum = (pick: (p: InstallmentPayment) => bigint): number => Number(done.reduce((t, p) => t + pick(p), 0n));
      return {
        installmentId: ids[index] ?? "",
        principalCents: sum((p) => p.principal),
        interestCents: sum((p) => p.interest),
        lateChargesCents: sum((p) => p.lateCharges),
        discountInterestCents: 0,
        discountLateChargesCents: 0,
        payments: done.map((p) => ({
          paidAt: p.paidAt,
          lateChargesCents: Number(p.lateCharges),
          interestCents: Number(p.interest),
          principalCents: Number(p.principal),
        })),
      };
    })
    .filter((a) => a.payments.length > 0);
}

const REAL_CASE = ["2026-09-10", "2026-10-09", "2026-11-10", "2026-12-04"];

describe("per-installment charges (hidden charges defect)", () => {
  const today = isoDate("2026-12-09");
  const detail = assessLoan(loan, rows, payAll(REAL_CASE), today);

  it("the open amounts of the installments add up to the outstanding balance", () => {
    const open = detail.installments.reduce((sum, i) => sum + i.openCents + i.lateChargesCents, 0);
    expect(open).toBe(detail.outstandingCents);
    expect(detail.outstandingCents).toBeGreaterThan(0);
  });

  it("shows charges charged, paid and open on every installment", () => {
    for (const i of detail.installments) {
      expect(i.lateChargesChargedCents).toBe(i.lateChargesPaidCents + i.lateChargesCents);
    }
    // R$ 5,00 pagos na parcela 1 sobre R$ 50,00 em atraso (RN-C03 vale para os encargos, DEC-E90-01)
    expect(detail.installments[0]).toMatchObject({
      lateChargesPaidCents: 500,
      lateChargesChargedCents: 500,
      openCents: 0,
    });
  });

  it("paid cents split into charges and the rest: paid minus charges paid never exceeds the installment", () => {
    for (const i of detail.installments) {
      expect(i.paidCents - i.lateChargesPaidCents + i.openCents).toBe(i.totalCents);
    }
  });

  it("an installment with charges still owed is not PAID", () => {
    const smaller: ConfirmedAllocation[] = [
      {
        installmentId: ids[0] ?? "",
        principalCents: 75000,
        interestCents: 30000,
        lateChargesCents: 100,
        discountInterestCents: 0,
        discountLateChargesCents: 0,
        payments: [{ paidAt: "2026-10-10", lateChargesCents: 100, interestCents: 30000, principalCents: 75000 }],
      },
    ];
    const partial = assessLoan(loan, rows, smaller, today);
    expect(partial.installments[0]?.lateChargesCents).toBeGreaterThan(0);
    expect(partial.installments[0]?.status).toBe("OVERDUE_PARTIAL");
  });
});
