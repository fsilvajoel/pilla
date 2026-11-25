import { bps, cents, isoDate, type LateTerms, type OpenInstallment } from "@pilla/finance";
import { describe, expect, it } from "vitest";
import { portfolioIndicators, type PortfolioLoan } from "./portfolio-indicators";

const TODAY = isoDate("2026-11-20");
const terms: LateTerms = {
  finePercent: bps(250n),
  lateInterestMonthlyRate: bps(120n),
  graceDays: 5,
  roundingStep: cents(500n),
};

function open(dueDate: string, principal: number, paid = 0): OpenInstallment {
  return {
    number: 1,
    dueDate: isoDate(dueDate),
    openPrincipal: cents(BigInt(principal)),
    openInterest: cents(0n),
    payments:
      paid === 0
        ? []
        : [
            {
              paidAt: isoDate("2026-11-01"),
              lateCharges: cents(0n),
              interest: cents(0n),
              principal: cents(BigInt(paid)),
            },
          ],
  };
}

const loan = (...opens: OpenInstallment[]): PortfolioLoan => ({ opens, terms });

describe("portfolioIndicators", () => {
  it("returns zeros for an empty portfolio", () => {
    const result = portfolioIndicators([], TODAY);
    expect(result.delinquencyBps).toBe(0n);
    expect(result.averageDaysOverdue).toBe(0);
    expect(result.endingSoonCount).toBe(0);
  });

  it("classifies loans and rounds delinquency down", () => {
    const result = portfolioIndicators(
      [
        loan(open("2026-11-19", 100000), open("2026-12-20", 100000)),
        loan(open("2026-12-10", 100000)),
        loan(open("2026-12-10", 50000, 50000)),
      ],
      TODAY,
    );
    expect(result.standing.overdue.count).toBe(1);
    expect(result.standing.current.count).toBe(1);
    expect(result.standing.partial.count).toBe(1);
    // 100000 de 350000 = 2857,14 bps.
    expect(result.delinquencyBps).toBe(2857n);
  });

  it("averages days overdue rounding down", () => {
    const result = portfolioIndicators([loan(open("2026-11-19", 1000), open("2026-11-16", 1000))], TODAY);
    expect(result.averageDaysOverdue).toBe(2);
  });

  it("counts ending soon only inside the 30-day window", () => {
    const result = portfolioIndicators(
      [
        loan(open("2026-12-20", 1000)),
        loan(open("2026-12-21", 1000)),
        loan(open("2026-11-20", 1000)),
        loan(open("2026-11-19", 1000)),
      ],
      TODAY,
    );
    expect(result.endingSoonCount).toBe(2);
  });

  it("treats an installment without payments as not partial", () => {
    const bare: OpenInstallment = {
      number: 1,
      dueDate: isoDate("2026-12-20"),
      openPrincipal: cents(1000n),
      openInterest: cents(0n),
    };
    const result = portfolioIndicators([loan(bare)], TODAY);
    expect(result.standing.current.count).toBe(1);
    expect(result.standing.partial.count).toBe(0);
  });
});
