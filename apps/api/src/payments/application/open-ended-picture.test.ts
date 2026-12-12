import { bps, cents, isoDate, type OpenEndedTerms } from "@pilla/finance";
import { describe, expect, it } from "vitest";
import type { PaymentLoan, PaymentLoanInstallment } from "../../lending/domain/payment-loan";
import type { ConfirmedPrepayment } from "../public/confirmed-allocations";
import { openEndedPictureOf } from "./open-ended-picture";

// RFC-006 §3.3/§3.4: parcelas pendentes e principal não parcelado vistos pelo pagamento, sem banco.
// R$ 5.000,00 a 10% a.m., parcela fixa R$ 600,00: juros do 1º mês R$ 500,00, amortização R$ 100,00.
const terms: OpenEndedTerms = {
  principal: cents(500000n),
  monthlyInterestRate: bps(1000n),
  fixedInstallment: cents(60000n),
  interestBase: "CURRENT_BALANCE",
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: isoDate("2026-12-14"),
  disbursementDate: isoDate("2026-11-14"),
  roundingStep: cents(500n),
};

const INSTALLMENT_1: PaymentLoanInstallment = {
  id: "inst-1",
  number: 1,
  dueDate: "2026-12-14",
  principalCents: 10000,
  interestCents: 50000,
  createdAt: new Date("2026-11-14T15:00:00Z"),
};

// Reforço confirmado em 20/11: principal abatido sem parcela (RFC-006 §3.6).
const PREPAYMENT: ConfirmedPrepayment = {
  paymentId: "00000000-0000-7000-8000-000000000001",
  amountCents: 100000,
  principalCents: 100000,
  paidAt: "2026-11-20",
  confirmedAt: new Date("2026-11-20T15:00:00Z"),
};

function loan(overrides: Partial<PaymentLoan> = {}): PaymentLoan {
  return {
    id: "00000000-0000-7000-8000-000000000002",
    loanNumber: "2026-0001",
    personId: "00000000-0000-7000-8000-000000000003",
    status: "ACTIVE",
    type: "INTEREST_ONLY",
    accountId: "00000000-0000-7000-8000-000000000004",
    disbursedAt: "2026-11-14",
    successorLoanId: null,
    lateTerms: {
      finePercent: bps(200n),
      lateInterestMonthlyRate: bps(100n),
      graceDays: 0,
      roundingStep: cents(500n),
    },
    openEnded: terms,
    installments: [],
    ...overrides,
  };
}

describe("openEndedPictureOf", () => {
  it("returns the stored installments and zero unscheduled principal outside the monthly-interest type", () => {
    const picture = openEndedPictureOf(loan({ openEnded: null, installments: [INSTALLMENT_1] }), [], "2026-11-14");
    expect(picture.installments).toEqual([INSTALLMENT_1]);
    expect(picture.unscheduled).toBe(0n);
  });

  it("adds the due installment as pending-1 before it is written, keeping the rest unscheduled", () => {
    const picture = openEndedPictureOf(loan(), [], "2026-11-14");
    expect(picture.installments).toHaveLength(1);
    expect(picture.installments[0]).toMatchObject({
      id: "pending-1",
      number: 1,
      dueDate: "2026-12-14",
      principalCents: 10000,
      interestCents: 50000,
    });
    expect(picture.unscheduled).toBe(490000n);
  });

  it("adds the next installment as pending-2 on the following due date", () => {
    const picture = openEndedPictureOf(loan({ installments: [INSTALLMENT_1] }), [], "2026-12-14");
    expect(picture.installments.map((item) => item.id)).toEqual(["inst-1", "pending-2"]);
    expect(picture.installments[1]).toMatchObject({
      number: 2,
      dueDate: "2027-01-14",
      principalCents: 11000,
      interestCents: 49000,
    });
  });

  it("adds no pending installment for a written-off contract", () => {
    const picture = openEndedPictureOf(
      loan({ status: "WRITTEN_OFF", installments: [INSTALLMENT_1] }),
      [],
      "2026-12-14",
    );
    expect(picture.installments).toEqual([INSTALLMENT_1]);
  });

  it("a confirmed prepayment after installment 1 reduces the unscheduled principal", () => {
    const picture = openEndedPictureOf(loan({ installments: [INSTALLMENT_1] }), [PREPAYMENT], "2026-11-14");
    expect(picture.installments).toEqual([INSTALLMENT_1]);
    expect(picture.unscheduled).toBe(390000n);
  });
});
