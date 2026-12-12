import { describe, expect, it } from "vitest";
import { AllocationError } from "./allocation";
import type { LateTerms, OpenInstallment } from "./balance";
import { isoDate } from "./date";
import { allocatePayoffWithDiscount, DiscountError, maxDiscount } from "./discount";
import { bps, cents } from "./money";

const terms: LateTerms = {
  finePercent: bps(200n),
  lateInterestMonthlyRate: bps(100n),
  graceDays: 0,
  roundingStep: cents(500n),
};

function open(number: number, dueDate: string, principal: bigint, interest: bigint): OpenInstallment {
  return { number, dueDate: isoDate(dueDate), openPrincipal: cents(principal), openInterest: cents(interest) };
}

function errorOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

function codeOf(fn: () => unknown): string | undefined {
  const error = errorOf(fn);
  return error instanceof DiscountError || error instanceof AllocationError ? error.code : undefined;
}

// CA-01 depois de pagas as parcelas 1 e 2: parcelas 3 a 6 em aberto.
const ca01 = [
  open(3, "2027-02-14", 83333n, 31667n),
  open(4, "2027-03-14", 83333n, 31667n),
  open(5, "2027-04-14", 83333n, 31667n),
  open(6, "2027-05-14", 83335n, 31665n),
];
const feb1 = isoDate("2027-02-01");
const late = [open(1, "2027-01-10", 80000n, 20000n)];
const jan25 = isoDate("2027-01-25");

describe("allocatePayoffWithDiscount", () => {
  it("D-01: single installment, early payoff -> discount on interest only", () => {
    const single = [open(1, "2027-01-15", 500000n, 50000n)];
    const result = allocatePayoffWithDiscount(cents(530000n), cents(20000n), single, terms, isoDate("2027-01-05"));
    expect(result.totalDue).toBe(550000n);
    expect(result.maxDiscount).toBe(50000n);
    expect(result.discount).toEqual([{ installmentNumber: 1, lateCharges: 0n, interest: 20000n }]);
    expect(result.payment).toEqual([
      { installmentNumber: 1, lateCharges: 0n, interest: 30000n, principal: 500000n, status: "PAID" },
    ]);
  });

  it("D-02: newest installments lose interest first (P6, P5, then part of P4)", () => {
    const result = allocatePayoffWithDiscount(cents(390000n), cents(70000n), ca01, terms, feb1);
    expect(result.totalDue).toBe(460000n);
    expect(result.maxDiscount).toBe(126666n);
    expect(result.discount).toEqual([
      { installmentNumber: 4, lateCharges: 0n, interest: 6668n },
      { installmentNumber: 5, lateCharges: 0n, interest: 31667n },
      { installmentNumber: 6, lateCharges: 0n, interest: 31665n },
    ]);
    expect(result.payment).toEqual([
      { installmentNumber: 3, lateCharges: 0n, interest: 31667n, principal: 83333n, status: "PAID" },
      { installmentNumber: 4, lateCharges: 0n, interest: 24999n, principal: 83333n, status: "PAID" },
      { installmentNumber: 5, lateCharges: 0n, interest: 0n, principal: 83333n, status: "PAID" },
      { installmentNumber: 6, lateCharges: 0n, interest: 0n, principal: 83335n, status: "PAID" },
    ]);
  });

  it("D-03: discount at the exact ceiling leaves only principal in cash", () => {
    const result = allocatePayoffWithDiscount(cents(333334n), cents(126666n), ca01, terms, feb1);
    expect(result.payment.map((p) => [p.installmentNumber, p.interest, p.principal])).toEqual([
      [3, 0n, 83333n],
      [4, 0n, 83333n],
      [5, 0n, 83333n],
      [6, 0n, 83335n],
    ]);
  });

  it("D-04: after interest, the discount eats late charges", () => {
    const result = allocatePayoffWithDiscount(cents(81500n), cents(21000n), late, terms, jan25);
    expect(result.totalDue).toBe(102500n);
    expect(result.maxDiscount).toBe(22500n);
    expect(result.discount).toEqual([{ installmentNumber: 1, lateCharges: 1000n, interest: 20000n }]);
    expect(result.payment).toEqual([
      { installmentNumber: 1, lateCharges: 1500n, interest: 0n, principal: 80000n, status: "PAID" },
    ]);
  });

  it("late charges are discounted newest first, after all the interest", () => {
    const two = [open(1, "2027-01-05", 50000n, 0n), open(2, "2027-01-10", 50000n, 0n)];
    const charges = maxDiscount(two, terms, jan25); // sem juros: só encargos
    const first = allocatePayoffWithDiscount(cents(100000n), cents(charges), two, terms, jan25);
    // desconto total dos encargos: a parcela 2 (mais nova) é a primeira a ser zerada
    const second = first.discount.find((d) => d.installmentNumber === 2);
    const older = first.discount.find((d) => d.installmentNumber === 1);
    expect((second?.lateCharges ?? 0n) + (older?.lateCharges ?? 0n)).toBe(charges);
    const partial = allocatePayoffWithDiscount(cents(100000n + charges - 500n), cents(500n), two, terms, jan25);
    expect(partial.discount).toEqual([{ installmentNumber: 2, lateCharges: 500n, interest: 0n }]);
  });

  it("ties on due date: the higher installment number is discounted first", () => {
    const tied = [open(1, "2027-03-01", 1000n, 500n), open(2, "2027-03-01", 1000n, 500n)];
    const result = allocatePayoffWithDiscount(cents(2700n), cents(300n), tied, terms, feb1);
    expect(result.discount).toEqual([{ installmentNumber: 2, lateCharges: 0n, interest: 300n }]);
  });

  it("D-05: above the ceiling -> DISCOUNT_EXCEEDS_LIMIT; at the ceiling is accepted", () => {
    expect(codeOf(() => allocatePayoffWithDiscount(cents(79999n), cents(22501n), late, terms, jan25))).toBe(
      "DISCOUNT_EXCEEDS_LIMIT",
    );
    const ok = allocatePayoffWithDiscount(cents(80000n), cents(22500n), late, terms, jan25);
    expect(ok.payment).toEqual([
      { installmentNumber: 1, lateCharges: 0n, interest: 0n, principal: 80000n, status: "PAID" },
    ]);
  });

  it("D-06: A + D different from the amount due -> DISCOUNT_REQUIRES_PAYOFF", () => {
    expect(codeOf(() => allocatePayoffWithDiscount(cents(300000n), cents(70000n), ca01, terms, feb1))).toBe(
      "DISCOUNT_REQUIRES_PAYOFF",
    );
    expect(codeOf(() => allocatePayoffWithDiscount(cents(400000n), cents(70000n), ca01, terms, feb1))).toBe(
      "DISCOUNT_REQUIRES_PAYOFF",
    );
  });

  it("RN-D: discount must be positive and the cash amount too", () => {
    expect(codeOf(() => allocatePayoffWithDiscount(cents(460000n), cents(0n), ca01, terms, feb1))).toBe(
      "INVALID_DISCOUNT",
    );
    expect(codeOf(() => allocatePayoffWithDiscount(cents(0n), cents(460000n), ca01, terms, feb1))).toBe(
      "INVALID_PAYMENT",
    );
  });

  it("installments with nothing open are ignored", () => {
    const withPaid = [open(2, "2027-01-15", 0n, 0n), ...late];
    const result = allocatePayoffWithDiscount(cents(81500n), cents(21000n), withPaid, terms, jan25);
    expect(result.discount.map((d) => d.installmentNumber)).toEqual([1]);
  });

  it("an installment fully covered by the discount has no cash line", () => {
    const zeroPrincipal = [open(1, "2027-03-01", 0n, 500n), open(2, "2027-02-10", 1000n, 0n)];
    const result = allocatePayoffWithDiscount(cents(1000n), cents(500n), zeroPrincipal, terms, feb1);
    expect(result.payment.map((p) => p.installmentNumber)).toEqual([2]);
    expect(result.discount).toEqual([{ installmentNumber: 1, lateCharges: 0n, interest: 500n }]);
  });

  it("DiscountError carries its code as message", () => {
    expect(new DiscountError("INVALID_DISCOUNT").message).toBe("INVALID_DISCOUNT");
  });
});

describe("maxDiscount", () => {
  it("sums open interest and late charges, never principal", () => {
    expect(maxDiscount(late, terms, jan25)).toBe(22500n);
    expect(maxDiscount(ca01, terms, feb1)).toBe(126666n);
    expect(maxDiscount([], terms, feb1)).toBe(0n);
  });
});
