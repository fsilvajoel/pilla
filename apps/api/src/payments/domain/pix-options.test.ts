import { bps, cents, isoDate, type LateTerms, type OpenInstallment } from "@pilla/finance";
import { describe, expect, it } from "vitest";
import { pixOptionsOf } from "./pix-options";

// E18 D3: valor das opções da cobrança Pix, sobre as parcelas em aberto na ordem da alocação (RN-R02).
const TERMS: LateTerms = {
  finePercent: bps(200n),
  lateInterestMonthlyRate: bps(100n),
  graceDays: 0,
  roundingStep: cents(1n),
};
const open = (number: number, dueDate: string, principal: bigint, interest: bigint): OpenInstallment => ({
  number,
  dueDate: isoDate(dueDate),
  openPrincipal: cents(principal),
  openInterest: cents(interest),
});
const TODAY = isoDate("2026-11-20");

describe("pixOptionsOf", () => {
  it("offers nothing when no installment is open", () => {
    expect(pixOptionsOf([open(1, "2026-11-20", 0n, 0n)], TERMS, TODAY)).toEqual([]);
  });

  it("offers only the next installment when none is overdue", () => {
    const options = pixOptionsOf(
      [open(2, "2026-12-20", 100000n, 20000n), open(1, "2026-11-20", 100000n, 20000n)],
      TERMS,
      TODAY,
    );
    expect(options).toEqual([{ option: "NEXT_INSTALLMENT", amountCents: 120000, installmentNumbers: [1] }]);
  });

  it("does not offer the overdue total with a single overdue installment", () => {
    const options = pixOptionsOf(
      [open(1, "2026-11-19", 100000n, 20000n), open(2, "2026-12-20", 100000n, 20000n)],
      TERMS,
      TODAY,
    );
    expect(options.map((item) => item.option)).toEqual(["NEXT_INSTALLMENT"]);
    expect(options[0]?.amountCents).toBeGreaterThan(120000);
  });

  it("offers the overdue total with two or more overdue installments, with late charges", () => {
    const options = pixOptionsOf(
      [
        open(3, "2026-12-20", 100000n, 20000n),
        open(2, "2026-11-10", 100000n, 20000n),
        open(1, "2026-10-20", 100000n, 20000n),
      ],
      TERMS,
      TODAY,
    );
    expect(options.map((item) => item.option)).toEqual(["NEXT_INSTALLMENT", "OVERDUE_TOTAL"]);
    const [next, total] = options;
    expect(next?.installmentNumbers).toEqual([1]);
    expect(total?.installmentNumbers).toEqual([1, 2]);
    expect(total?.amountCents).toBeGreaterThan(240000);
    expect(total?.amountCents).toBeGreaterThan(next?.amountCents ?? 0);
  });

  it("breaks due date ties by installment number", () => {
    const options = pixOptionsOf([open(2, "2026-11-20", 100n, 0n), open(1, "2026-11-20", 100n, 0n)], TERMS, TODAY);
    expect(options[0]?.installmentNumbers).toEqual([1]);
  });

  it("skips an installment with nothing left to pay", () => {
    const options = pixOptionsOf([open(1, "2026-10-20", 0n, 0n), open(2, "2026-11-20", 500n, 0n)], TERMS, TODAY);
    expect(options[0]?.installmentNumbers).toEqual([2]);
  });
});
