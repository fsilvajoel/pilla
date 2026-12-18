import { describe, expect, it } from "vitest";
import { bps, cents, firstPeriodInterest, generateSchedule, isoDate, rateFromInstallment } from "@pilla/finance";
import type { Frequency, ScheduleInput } from "@pilla/finance";
import type { LoanDetailResponse } from "@pilla/schemas";
import { buildPreviewInput, preview } from "./loan-draft-preview";

const MONTH_1: Frequency = { unit: "MONTH", interval: 1 };

function makeLoan(overrides: Partial<LoanDetailResponse>): LoanDetailResponse {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    loanNumber: "2026-0001",
    personId: "00000000-0000-4000-8000-000000000002",
    personName: "Cliente Teste",
    type: "INSTALLMENT",
    status: "DRAFT",
    version: 1,
    originLoanId: null,
    standing: null,
    principalCents: 500000,
    monthlyInterestRateBps: 633,
    installmentAmountCents: null,
    installmentCount: 6,
    fixedInstallmentCents: null,
    interestBase: null,
    frequency: MONTH_1,
    firstDueDate: "2026-12-14",
    contractedAt: "2026-11-14",
    disbursedAt: null,
    lateFeeBps: 200,
    lateInterestMonthlyBps: 100,
    gracePeriodDays: 0,
    roundingStepCents: 500,
    totalCents: 0,
    interestCents: 0,
    paidCents: 0,
    discountCents: 0,
    outstandingCents: 0,
    installments: [],
    openEnded: null,
    ...overrides,
  };
}

// Replica scheduleInputOf do backend (apps/api loans-service.ts), RFC-008 §3.3.
function backendInputOf(loan: LoanDetailResponse, disbursedAt: string): ScheduleInput {
  const terms = {
    principal: cents(BigInt(loan.principalCents)),
    monthlyInterestRate: bps(BigInt(loan.monthlyInterestRateBps)),
    firstDueDate: isoDate(loan.firstDueDate),
    frequency: loan.frequency,
    disbursementDate: isoDate(disbursedAt),
    roundingStep: cents(BigInt(loan.roundingStepCents)),
    ...(loan.installmentAmountCents === null ? {} : { installmentAmount: cents(BigInt(loan.installmentAmountCents)) }),
  };
  if (loan.type === "SINGLE_PAYMENT") return { ...terms, type: "SINGLE_PAYMENT" };
  return { ...terms, type: "INSTALLMENT", count: loan.installmentCount ?? 0 };
}

// Contrato pela parcela: o backend grava a taxa implícita (creationPricing).
function byInstallment(
  principal: number,
  amount: number,
  count: number,
  frequency: Frequency,
): Partial<LoanDetailResponse> {
  const rate = rateFromInstallment(cents(BigInt(principal)), cents(BigInt(amount)), count, frequency);
  return {
    principalCents: principal,
    installmentAmountCents: amount,
    installmentCount: count,
    frequency,
    monthlyInterestRateBps: Number(rate),
  };
}

const scenarios: ReadonlyArray<{ name: string; disbursedAt: string; loan: LoanDetailResponse }> = [
  { name: "INSTALLMENT pela taxa, 6x mensal", disbursedAt: "2026-11-14", loan: makeLoan({}) },
  {
    name: "INSTALLMENT pela parcela, 4x mensal",
    disbursedAt: "2026-11-10",
    loan: makeLoan({ ...byInstallment(300000, 100000, 4, MONTH_1), firstDueDate: "2026-12-10" }),
  },
  {
    name: "SINGLE_PAYMENT com installmentCount gravado 3",
    disbursedAt: "2026-11-14",
    loan: makeLoan({ type: "SINGLE_PAYMENT", installmentCount: 3, monthlyInterestRateBps: 1000 }),
  },
  {
    name: "INSTALLMENT 10x a cada 7 dias, fim de mês",
    disbursedAt: "2026-10-01",
    loan: makeLoan({ installmentCount: 10, frequency: { unit: "DAY", interval: 7 }, firstDueDate: "2026-10-31" }),
  },
  {
    name: "INSTALLMENT 5x a cada 15 dias",
    disbursedAt: "2026-11-01",
    loan: makeLoan({ installmentCount: 5, frequency: { unit: "DAY", interval: 15 }, firstDueDate: "2026-11-15" }),
  },
  {
    name: "INSTALLMENT pela parcela, 3x a cada 2 meses",
    disbursedAt: "2026-11-15",
    loan: makeLoan({
      ...byInstallment(400000, 150000, 3, { unit: "MONTH", interval: 2 }),
      firstDueDate: "2026-12-15",
    }),
  },
];

describe("preview: igualdade com generateSchedule do backend (RFC-008 §3.3)", () => {
  for (const { name, disbursedAt, loan } of scenarios) {
    it(name, () => {
      const result = preview(loan, isoDate(disbursedAt));
      expect(result.kind).toBe("CLOSED");
      if (result.kind !== "CLOSED") return;
      const expected = generateSchedule(backendInputOf(loan, disbursedAt));
      expect(result.schedule).toEqual(expected);
      expect(result.interest).toBe(expected.reduce((acc, l) => acc + l.interest, 0n));
      expect(result.total).toBe(expected.reduce((acc, l) => acc + l.total, 0n));
    });
  }
});

describe("preview: casos específicos", () => {
  it("pela parcela com taxa gravada diferente da implícita usa a taxa gravada, linha a linha", () => {
    const base = byInstallment(300000, 100000, 4, MONTH_1);
    const loan = makeLoan({ ...base, monthlyInterestRateBps: 900, firstDueDate: "2026-12-10" });
    expect(loan.monthlyInterestRateBps).not.toBe(base.monthlyInterestRateBps);
    const result = preview(loan, isoDate("2026-11-10"));
    expect(result.kind).toBe("CLOSED");
    if (result.kind !== "CLOSED") return;
    expect(result.schedule).toEqual(generateSchedule(backendInputOf(loan, "2026-11-10")));
    expect(result.monthlyRate).toBe(900n);
  });

  it("SINGLE_PAYMENT com taxa gravada gera uma linha igual ao generateSchedule", () => {
    const loan = makeLoan({
      type: "SINGLE_PAYMENT",
      installmentCount: null,
      monthlyInterestRateBps: 1250,
      installmentAmountCents: null,
    });
    const result = preview(loan, isoDate("2026-11-14"));
    expect(result.kind).toBe("CLOSED");
    if (result.kind !== "CLOSED") return;
    expect(result.schedule).toHaveLength(1);
    expect(result.schedule).toEqual(generateSchedule(backendInputOf(loan, "2026-11-14")));
    expect(result.monthlyRate).toBe(1250n);
  });

  it("SINGLE_PAYMENT gera exatamente uma linha mesmo com installmentCount gravado diferente de 1", () => {
    const loan = makeLoan({ type: "SINGLE_PAYMENT", installmentCount: 3, monthlyInterestRateBps: 1000 });
    expect(buildPreviewInput(loan).installmentCount).toBe(1);
    const result = preview(loan, isoDate("2026-11-14"));
    expect(result.kind === "CLOSED" && result.schedule.length).toBe(1);
  });

  it.each(["2026-12-14", "2026-12-20"])("firstDueDate <= desembolso (%s) devolve ERROR em pt-BR sem lançar", (date) => {
    const result = preview(makeLoan({}), isoDate(date));
    expect(result.kind).toBe("ERROR");
    if (result.kind === "ERROR") expect(result.message).toMatch(/vencimento/);
  });

  it("INTEREST_ONLY devolve juros do 1º período e as projeções CURRENT_BALANCE e BASE_DEBT", () => {
    const loan = makeLoan({
      type: "INTEREST_ONLY",
      principalCents: 10000000,
      monthlyInterestRateBps: 600,
      installmentCount: null,
      fixedInstallmentCents: 800000,
      interestBase: "CURRENT_BALANCE",
      firstDueDate: "2027-01-15",
    });
    const result = preview(loan, isoDate("2026-12-15"));
    expect(result.kind).toBe("OPEN_ENDED");
    if (result.kind !== "OPEN_ENDED") return;
    const expected = firstPeriodInterest({
      principal: cents(10000000n),
      monthlyInterestRate: bps(600n),
      fixedInstallment: cents(800000n),
      interestBase: "CURRENT_BALANCE",
      frequency: MONTH_1,
      firstDueDate: isoDate("2027-01-15"),
      disbursementDate: isoDate("2026-12-15"),
      roundingStep: cents(500n),
    });
    expect(result.firstPeriodInterest).toBe(expected);
    expect(result.fixedInstallment).toBe(800000n);
    expect(Object.keys(result.projections).sort()).toEqual(["BASE_DEBT", "CURRENT_BALANCE"]);
  });

  it("erro do motor vira ERROR sem lançar", () => {
    const loan = makeLoan({ installmentCount: null });
    expect(preview(loan, isoDate("2026-11-14")).kind).toBe("ERROR");
  });
});
