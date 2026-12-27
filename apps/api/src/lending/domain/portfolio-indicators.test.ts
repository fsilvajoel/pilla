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
});
