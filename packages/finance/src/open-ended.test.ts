import { describe, expect, it } from "vitest";
import { AllocationError } from "./allocation";
import type { LateTerms, OpenInstallment } from "./balance";
import { isoDate } from "./date";
import { bps, cents } from "./money";
import {
  allocateOpenEndedPayment,
  baseDebt,
  dueOpenEndedInstallments,
  firstPeriodInterest,
  nextOpenEndedInstallment,
  openEndedBalance,
  openEndedDueDate,
  OpenEndedError,
  periodStart,
  prepaymentQuote,
  prepaymentToFinishIn,
  projectOpenEnded,
  unscheduledPrincipal,
} from "./open-ended";
import type { InterestBase, OpenEndedFacts, OpenEndedTerms } from "./open-ended";

const lateTerms: LateTerms = {
  finePercent: bps(200n),
  lateInterestMonthlyRate: bps(100n),
  graceDays: 0,
  roundingStep: cents(500n),
};

function terms(
  principal: bigint,
  fixed: bigint,
  interestBase: InterestBase,
  extra: Partial<OpenEndedTerms> = {},
): OpenEndedTerms {
  return {
    principal: cents(principal),
    monthlyInterestRate: bps(1000n),
    fixedInstallment: cents(fixed),
    interestBase,
    frequency: { unit: "MONTH", interval: 1 },
    firstDueDate: isoDate("2027-01-10"),
    disbursementDate: isoDate("2026-12-10"),
    roundingStep: cents(500n),
    ...extra,
  };
}

function facts(scheduled: bigint[] = [], prepaid: bigint[] = [], sinceLast?: bigint): OpenEndedFacts {
  const all = scheduled.reduce((a, b) => a + b, 0n);
  return {
    scheduledPrincipal: scheduled.map(cents),
    prepaidPrincipal: prepaid.map(cents),
    scheduledPrincipalSinceLastPrepayment: cents(sinceLast ?? all),
  };
}

function open(number: number, dueDate: string, principal: bigint, interest: bigint): OpenInstallment {
  return { number, dueDate: isoDate(dueDate), openPrincipal: cents(principal), openInterest: cents(interest) };
}

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof AllocationError || error instanceof OpenEndedError) return error.code;
  }
  return undefined;
}

describe("facts", () => {
  it("unscheduledPrincipal subtracts scheduled and prepaid principal; baseDebt adds back the amortization since the last prepayment", () => {
    const t = terms(500000n, 100000n, "BASE_DEBT");
    expect(unscheduledPrincipal(t, facts())).toBe(500000n);
    expect(baseDebt(t, facts())).toBe(500000n);
    // OE-27: 3 parcelas de 50.000, reforço de 100.000 depois da parcela 3
    const afterPrepayment = facts([50000n, 50000n, 50000n], [100000n], 0n);
    expect(unscheduledPrincipal(t, afterPrepayment)).toBe(250000n);
    expect(baseDebt(t, afterPrepayment)).toBe(250000n);
    expect(baseDebt(t, facts([50000n, 50000n, 50000n, 25000n], [100000n], 25000n))).toBe(225000n + 25000n);
  });

  it("rejects facts that exceed the principal", () => {
    expect(code(() => unscheduledPrincipal(terms(1000n, 500n, "CURRENT_BALANCE"), facts([800n], [300n])))).toBe(
      "INVALID_OPEN_ENDED",
    );
  });
});

describe("dates and first period", () => {
  const t = terms(1000000n, 100000n, "CURRENT_BALANCE");
  it("computes due dates from the original date and period starts", () => {
    expect(openEndedDueDate(t, 1)).toBe("2027-01-10");
    expect(openEndedDueDate(t, 3)).toBe("2027-03-10");
    expect(periodStart(t, 1)).toBe("2026-12-10");
    expect(periodStart(t, 2)).toBe("2027-01-10");
  });

  it("RN-C21: first period interest rounds to the step", () => {
    expect(firstPeriodInterest(t)).toBe(100000n);
    expect(firstPeriodInterest(terms(100000n, 20000n, "CURRENT_BALANCE", { monthlyInterestRate: bps(633n) }))).toBe(
      6500n,
    );
  });
});

describe("nextOpenEndedInstallment", () => {
  it("OE-01: Matheus first installment is interest only", () => {
    for (const base of ["CURRENT_BALANCE", "BASE_DEBT"] as const) {
      expect(nextOpenEndedInstallment(terms(1000000n, 100000n, base), facts(), 1)).toEqual({
        number: 1,
        dueDate: "2027-01-10",
        principal: 0n,
        interest: 100000n,
        total: 100000n,
      });
    }
  });

  it("returns null when nothing is left to schedule", () => {
    expect(nextOpenEndedInstallment(terms(1000n, 500n, "CURRENT_BALANCE"), facts([1000n]), 2)).toBeNull();
  });

  it("never gives a negative amortization when the fixed installment is below the interest", () => {
    const next = nextOpenEndedInstallment(terms(1000000n, 50000n, "CURRENT_BALANCE"), facts(), 1);
    expect(next?.principal).toBe(0n);
    expect(next?.total).toBe(100000n);
  });

  it("OE-16: every 7 days, interest 2.333 rounds to 2.500", () => {
    const t = terms(100000n, 10000n, "CURRENT_BALANCE", {
      frequency: { unit: "DAY", interval: 7 },
      firstDueDate: isoDate("2026-12-17"),
    });
    const next = nextOpenEndedInstallment(t, facts(), 1);
    expect(next?.interest).toBe(2500n);
    expect(next?.principal).toBe(7500n);
  });
});

describe("schedules A and B (RFC-006 §4.1)", () => {
  const a = projectOpenEnded(terms(500000n, 100000n, "CURRENT_BALANCE"), facts(), 1);
  const b = projectOpenEnded(terms(500000n, 100000n, "BASE_DEBT"), facts(), 1);

  it("A pays off in 8 installments, the last one smaller", () => {
    expect(a.installments.map((i) => [i.interest, i.principal])).toEqual([
      [50000n, 50000n],
      [45000n, 55000n],
      [39500n, 60500n],
      [33500n, 66500n],
      [27000n, 73000n],
      [19500n, 80500n],
      [11500n, 88500n],
      [2500n, 26000n],
    ]);
    expect(a.installments[7]?.total).toBe(28500n);
    expect(a.totalInterest).toBe(228500n);
    expect(a.payoffDate).toBe("2027-08-10");
    expect(a.endless).toBe(false);
    expect(a.truncated).toBe(false);
  });

  it("B pays off in 10 installments with constant interest", () => {
    expect(b.installments).toHaveLength(10);
    expect(b.installments.every((i) => i.interest === 50000n && i.principal === 50000n)).toBe(true);
    expect(b.totalInterest).toBe(500000n);
    expect(b.payoffDate).toBe("2027-10-10");
  });

  it("OE-10: B with fixed 120.000 ends with 50.000 + 10.000", () => {
    const p = projectOpenEnded(terms(500000n, 120000n, "BASE_DEBT"), facts(), 1);
    expect(p.installments).toHaveLength(8);
    expect(p.installments[6]?.principal).toBe(70000n);
    expect(p.installments[7]).toMatchObject({ interest: 50000n, principal: 10000n, total: 60000n });
  });

  it("OE-23: fixed = interest never ends", () => {
    const p = projectOpenEnded(terms(1000000n, 100000n, "CURRENT_BALANCE"), facts(), 1);
    expect(p).toMatchObject({ endless: true, truncated: false, payoffDate: null, totalInterest: null });
    expect(p.installments).toHaveLength(1);
  });

  it("truncates at maxPeriods, but not when it finishes exactly there", () => {
    const t = terms(500000n, 100000n, "BASE_DEBT");
    expect(projectOpenEnded(t, facts(), 1, 3)).toMatchObject({
      truncated: true,
      payoffDate: null,
      totalInterest: null,
    });
    expect(projectOpenEnded(t, facts(), 1, 10).truncated).toBe(false);
    expect(projectOpenEnded(t, facts(), 1, 10).installments).toHaveLength(10);
  });

  it("projects nothing when there is no unscheduled principal", () => {
    const p = projectOpenEnded(terms(1000n, 500n, "BASE_DEBT"), facts([1000n]), 2);
    expect(p).toMatchObject({ installments: [], payoffDate: null, totalInterest: 0n, endless: false });
  });
});

describe("OE-27 / OE-28: base B after prepayments", () => {
  const b = terms(500000n, 100000n, "BASE_DEBT");
  const a = terms(500000n, 100000n, "CURRENT_BALANCE");
  const state = facts([50000n, 50000n, 50000n], [100000n], 0n);

  it("OE-27: B uses the debt base right after the prepayment", () => {
    const p = projectOpenEnded(b, state, 4);
    expect(p.installments.map((i) => [i.interest, i.principal])).toEqual([
      [25000n, 75000n],
      [25000n, 75000n],
      [25000n, 75000n],
      [25000n, 25000n],
    ]);
    expect(p.totalInterest).toBe(100000n);
  });

  it("OE-27: A, same case (unscheduled 234.500 after the real A installments; the RFC rounds it to 235.000)", () => {
    const p = projectOpenEnded(a, facts([50000n, 55000n, 60500n], [100000n], 0n), 4);
    expect(p.installments.map((i) => [i.interest, i.principal])).toEqual([
      [23500n, 76500n],
      [16000n, 84000n],
      [7500n, 74000n],
    ]);
    expect(p.installments[2]?.total).toBe(81500n);
  });

  it("OE-28: a second prepayment of 25.000 after installment 5 rebuilds the base", () => {
    const after5 = facts([50000n, 50000n, 50000n, 75000n, 75000n], [100000n, 25000n], 0n);
    expect(unscheduledPrincipal(b, after5)).toBe(75000n);
    expect(nextOpenEndedInstallment(b, after5, 6)).toMatchObject({ interest: 7500n, principal: 75000n, total: 82500n });
  });
});

describe("dueOpenEndedInstallments", () => {
  const t = terms(1000000n, 100000n, "CURRENT_BALANCE");

  it("writes the first installment on activation and none before the period starts", () => {
    expect(dueOpenEndedInstallments(t, facts(), 0, isoDate("2026-12-10")).map((i) => i.number)).toEqual([1]);
    expect(dueOpenEndedInstallments(t, facts([0n]), 1, isoDate("2027-01-09"))).toEqual([]);
    expect(dueOpenEndedInstallments(t, facts([0n]), 1, isoDate("2027-01-10")).map((i) => i.number)).toEqual([2]);
  });

  it("OE-21: a late routine writes several installments, each with the current unscheduled principal", () => {
    const b = terms(1000000n, 100000n, "BASE_DEBT");
    const state = facts([0n, 0n], [500000n], 0n);
    const due = dueOpenEndedInstallments(b, state, 2, isoDate("2027-04-15"));
    expect(due.map((i) => i.number)).toEqual([3, 4, 5]);
    expect(due.map((i) => [i.interest, i.principal])).toEqual([
      [50000n, 50000n],
      [50000n, 50000n],
      [50000n, 50000n],
    ]);
  });

  it("stops when the principal is fully scheduled", () => {
    const small = terms(150000n, 100000n, "CURRENT_BALANCE");
    const due = dueOpenEndedInstallments(small, facts(), 0, isoDate("2028-12-10"));
    expect(due.map((i) => i.number)).toEqual([1, 2]);
  });
});

describe("openEndedBalance", () => {
  it("OE-02/OE-11: adds the unscheduled principal to the open installments", () => {
    const installments = [open(2, "2027-02-10", 55000n, 45000n)];
    expect(openEndedBalance(installments, cents(395000n), lateTerms, isoDate("2027-01-20"))).toBe(495000n);
  });

  it("paying exactly the interest-only installment leaves the balance positive", () => {
    expect(openEndedBalance([open(1, "2027-01-10", 0n, 0n)], cents(1000000n), lateTerms, isoDate("2027-01-10"))).toBe(
      1000000n,
    );
  });
});

describe("allocateOpenEndedPayment", () => {
  const input = (
    amount: bigint,
    kind: "REGULAR" | "PREPAYMENT",
    installments: OpenInstallment[],
    unscheduled: bigint,
    paidAt: string,
  ) => ({
    amount: cents(amount),
    kind,
    installments,
    unscheduledPrincipal: cents(unscheduled),
    lateTerms,
    paidAt: isoDate(paidAt),
  });

  it("OE-03: a prepayment with nothing due goes all to the unscheduled principal", () => {
    const result = allocateOpenEndedPayment(
      input(500000n, "PREPAYMENT", [open(2, "2027-02-10", 0n, 100000n)], 1000000n, "2027-01-25"),
    );
    expect(result).toEqual({ allocations: [], prepaymentPrincipal: 500000n });
  });

  it("OE-06: pays the overdue installment (charges, interest) first, the rest is prepayment", () => {
    const result = allocateOpenEndedPayment(
      input(
        600000n,
        "PREPAYMENT",
        [open(2, "2027-02-10", 0n, 100000n), open(3, "2027-03-10", 0n, 100000n)],
        1000000n,
        "2027-02-25",
      ),
    );
    expect(result.allocations).toEqual([
      { installmentNumber: 2, lateCharges: 2500n, interest: 100000n, principal: 0n, status: "PAID" },
    ]);
    expect(result.prepaymentPrincipal).toBe(497500n);
  });

  it("OE-07: a regular payment above the installment becomes an automatic prepayment", () => {
    const result = allocateOpenEndedPayment(
      input(
        150000n,
        "REGULAR",
        [open(1, "2027-01-10", 0n, 100000n), open(2, "2027-02-10", 0n, 100000n)],
        1000000n,
        "2027-01-10",
      ),
    );
    expect(result.allocations).toHaveLength(1);
    expect(result.allocations[0]).toMatchObject({ installmentNumber: 1, interest: 100000n, status: "PAID" });
    expect(result.prepaymentPrincipal).toBe(50000n);
  });

  it("OE-08: a regular payment with nothing due pays the next installment first", () => {
    const result = allocateOpenEndedPayment(
      input(150000n, "REGULAR", [open(2, "2027-02-10", 0n, 100000n)], 1000000n, "2027-01-25"),
    );
    expect(result.allocations).toEqual([
      { installmentNumber: 2, lateCharges: 0n, interest: 100000n, principal: 0n, status: "PAID" },
    ]);
    expect(result.prepaymentPrincipal).toBe(50000n);
  });

  it("a partial regular payment stays on the installment of the turn", () => {
    const result = allocateOpenEndedPayment(
      input(40000n, "REGULAR", [open(2, "2027-02-10", 0n, 100000n)], 1000000n, "2027-01-25"),
    );
    expect(result.allocations[0]).toMatchObject({ interest: 40000n, status: "PARTIAL" });
    expect(result.prepaymentPrincipal).toBe(0n);
  });

  it("a regular payment with no open installment at all goes to the unscheduled principal", () => {
    const result = allocateOpenEndedPayment(
      input(10000n, "REGULAR", [open(1, "2027-01-10", 0n, 0n)], 50000n, "2027-01-25"),
    );
    expect(result).toEqual({ allocations: [], prepaymentPrincipal: 10000n });
  });

  it("step 3: the leftover after the unscheduled principal goes to the remaining installments", () => {
    const result = allocateOpenEndedPayment(
      input(
        100000n,
        "PREPAYMENT",
        [open(2, "2027-02-10", 5000n, 1000n), open(3, "2027-03-10", 0n, 4000n)],
        90000n,
        "2027-01-25",
      ),
    );
    expect(result.prepaymentPrincipal).toBe(90000n);
    expect(result.allocations).toEqual([
      { installmentNumber: 2, lateCharges: 0n, interest: 1000n, principal: 5000n, status: "PAID" },
      { installmentNumber: 3, lateCharges: 0n, interest: 4000n, principal: 0n, status: "PAID" },
    ]);
  });

  it("OE-12: payoff pays the open installment and the whole unscheduled principal", () => {
    const result = allocateOpenEndedPayment(
      input(495000n, "REGULAR", [open(2, "2027-02-10", 55000n, 45000n)], 395000n, "2027-01-20"),
    );
    expect(result.prepaymentPrincipal).toBe(395000n);
    expect(result.allocations[0]).toMatchObject({ installmentNumber: 2, status: "PAID" });
  });

  it("OE-18 and invalid amounts", () => {
    const installments = [open(2, "2027-02-10", 55000n, 45000n)];
    expect(code(() => allocateOpenEndedPayment(input(495001n, "REGULAR", installments, 395000n, "2027-01-20")))).toBe(
      "PAYMENT_EXCEEDS_BALANCE",
    );
    expect(code(() => allocateOpenEndedPayment(input(0n, "REGULAR", installments, 395000n, "2027-01-20")))).toBe(
      "INVALID_PAYMENT",
    );
  });
});

describe("prepaymentQuote", () => {
  const t = (base: InterestBase): OpenEndedTerms => terms(1000000n, 100000n, base);
  const stored = [open(1, "2027-01-10", 0n, 0n), open(2, "2027-02-10", 0n, 100000n)];

  it("OE-03/OE-04: a 500.000 prepayment on 25/01 takes effect from 10/03 (A)", () => {
    const quote = prepaymentQuote({
      terms: t("CURRENT_BALANCE"),
      facts: facts([0n, 0n]),
      generatedCount: 2,
      installments: stored,
      lateTerms,
      amount: cents(500000n),
      date: isoDate("2027-01-25"),
    });
    expect(quote.allocation).toEqual({ allocations: [], prepaymentPrincipal: 500000n });
    expect(quote.effectiveFromDueDate).toBe("2027-03-10");
    expect(quote.before).toMatchObject({
      unscheduledPrincipal: 1000000n,
      nextInterest: 100000n,
      remainingInstallments: null,
    });
    expect(quote.before.payoffDate).toBeNull();
    expect(quote.before.futureInterest).toBeNull();
    expect(quote.after).toMatchObject({
      unscheduledPrincipal: 500000n,
      nextInterest: 50000n,
      nextAmortization: 50000n,
      remainingInstallments: 8,
      payoffDate: "2027-10-10",
      futureInterest: 228500n,
    });
  });

  it("OE-05: with base B the quote has 10 installments", () => {
    const quote = prepaymentQuote({
      terms: t("BASE_DEBT"),
      facts: facts([0n, 0n]),
      generatedCount: 2,
      installments: stored,
      lateTerms,
      amount: cents(500000n),
      date: isoDate("2027-01-25"),
    });
    expect(quote.after).toMatchObject({ remainingInstallments: 10, payoffDate: "2027-12-10", futureInterest: 500000n });
  });

  it("OE-09: on 10/02 the installment 3 is written first, so the effect starts on 10/04", () => {
    const quote = prepaymentQuote({
      terms: t("CURRENT_BALANCE"),
      facts: facts([0n, 0n]),
      generatedCount: 2,
      installments: stored,
      lateTerms,
      amount: cents(500000n),
      date: isoDate("2027-02-10"),
    });
    expect(quote.effectiveFromDueDate).toBe("2027-04-10");
    // parcela 2 vence hoje: é paga primeiro
    expect(quote.allocation.allocations).toHaveLength(1);
    expect(quote.allocation.prepaymentPrincipal).toBe(400000n);
  });

  it("has no effective date when the amount does not reduce the unscheduled principal or pays it all", () => {
    const none = prepaymentQuote({
      terms: t("CURRENT_BALANCE"),
      facts: facts([0n, 0n]),
      generatedCount: 2,
      installments: stored,
      lateTerms,
      amount: cents(50000n),
      date: isoDate("2027-01-25"),
    });
    expect(none.allocation.prepaymentPrincipal).toBe(50000n);
    const dueOnly = prepaymentQuote({
      terms: t("CURRENT_BALANCE"),
      facts: facts([0n, 0n]),
      generatedCount: 2,
      installments: stored,
      lateTerms,
      amount: cents(100000n),
      date: isoDate("2027-02-10"),
    });
    expect(dueOnly.allocation.prepaymentPrincipal).toBe(0n);
    expect(dueOnly.effectiveFromDueDate).toBeNull();
    const all = prepaymentQuote({
      terms: t("CURRENT_BALANCE"),
      facts: facts([0n, 0n]),
      generatedCount: 2,
      installments: stored,
      lateTerms,
      amount: cents(1100000n),
      date: isoDate("2027-01-25"),
    });
    expect(all.effectiveFromDueDate).toBeNull();
    expect(all.after).toMatchObject({
      unscheduledPrincipal: 0n,
      nextInterest: 0n,
      nextAmortization: 0n,
      remainingInstallments: 0,
    });
  });
});

describe("OE-22: quit in N installments", () => {
  const stored = facts([0n, 0n]);
  const quote = (base: InterestBase, periods: number): bigint =>
    prepaymentToFinishIn(terms(1000000n, 100000n, base), stored, 3, periods);

  it("matches the shortcuts of the RFC", () => {
    expect(quote("CURRENT_BALANCE", 6)).toBe(564500n);
    expect(quote("CURRENT_BALANCE", 12)).toBe(318500n);
    expect(quote("BASE_DEBT", 6)).toBe(625000n);
    expect(quote("BASE_DEBT", 12)).toBe(454000n);
  });

  it("never exceeds the unscheduled principal, even when it is not a multiple of the step", () => {
    expect(prepaymentToFinishIn(terms(1200n, 500n, "BASE_DEBT"), facts(), 1, 0)).toBe(1200n);
  });

  it("is zero when it already finishes in time", () => {
    expect(prepaymentToFinishIn(terms(1000n, 500n, "CURRENT_BALANCE"), facts(), 1, 12)).toBe(0n);
  });
});
