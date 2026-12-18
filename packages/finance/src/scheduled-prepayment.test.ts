import { describe, expect, it } from "vitest";
import { cents } from "./money";
import { ScheduleError } from "./schedule";
import { generateScheduleWithScheduledPrepayment, normalizePrepaymentPositions } from "./scheduled-prepayment";

const sum = (values: readonly bigint[]): bigint => values.reduce((a, b) => a + b, 0n);

describe("generateScheduleWithScheduledPrepayment", () => {
  it("caso do Joel: 10.000,00 em 6 parcelas de 2.000,00 com reforço de 1.330,00 em 2, 4 e 6", () => {
    const result = generateScheduleWithScheduledPrepayment({
      principal: cents(1000000n),
      fixedInstallmentCents: cents(200000n),
      installmentCount: 6,
      scheduledPrepaymentCents: cents(133000n),
      prepaymentPositions: [2, 4, 6],
    });
    expect(result.rows.map((r) => r.totalCents)).toEqual([200000n, 333000n, 200000n, 333000n, 200000n, 333000n]);
    expect(result.rows.map((r) => r.prepaymentCents)).toEqual([0n, 133000n, 0n, 133000n, 0n, 133000n]);
    expect(result.rows.map((r) => r.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.rows.map((r) => r.principalCents)).toEqual([166666n, 166666n, 166666n, 166666n, 166666n, 166670n]);
    expect(result.rows.map((r) => r.interestCents)).toEqual([33334n, 166334n, 33334n, 166334n, 33334n, 166330n]);
    expect(sum(result.rows.map((r) => r.totalCents))).toBe(1599000n);
    expect(result.interestTotalCents).toBe(599000n);
    expect(result.equivalentRateBps).toBe(998n);
  });

  it("sem reforço: posições vazias mantêm só a parcela fixa", () => {
    const result = generateScheduleWithScheduledPrepayment({
      principal: cents(100000n),
      fixedInstallmentCents: cents(55000n),
      installmentCount: 2,
      scheduledPrepaymentCents: cents(0n),
      prepaymentPositions: [],
    });
    expect(result.rows.map((r) => r.totalCents)).toEqual([55000n, 55000n]);
    expect(result.rows.every((r) => r.prepaymentCents === 0n)).toBe(true);
    expect(result.interestTotalCents).toBe(10000n);
    expect(result.equivalentRateBps).toBe(500n);
  });

  it("principal não divisível por n: a última parcela leva o resto e a soma fecha", () => {
    const result = generateScheduleWithScheduledPrepayment({
      principal: cents(100001n),
      fixedInstallmentCents: cents(40000n),
      installmentCount: 3,
      scheduledPrepaymentCents: cents(10000n),
      prepaymentPositions: [3],
    });
    expect(result.rows.map((r) => r.principalCents)).toEqual([33333n, 33333n, 33335n]);
    expect(sum(result.rows.map((r) => r.principalCents))).toBe(100001n);
    expect(result.interestTotalCents).toBe(sum(result.rows.map((r) => r.totalCents)) - 100001n);
  });

  it("erro para quantidade de parcelas inválida", () => {
    for (const installmentCount of [0, -1, 1.5]) {
      expect(() =>
        generateScheduleWithScheduledPrepayment({
          principal: cents(100000n),
          fixedInstallmentCents: cents(50000n),
          installmentCount,
          scheduledPrepaymentCents: cents(0n),
          prepaymentPositions: [],
        }),
      ).toThrow(ScheduleError);
    }
  });

  it("erro para posição fora do intervalo 1..n", () => {
    for (const position of [0, 4]) {
      expect(() =>
        generateScheduleWithScheduledPrepayment({
          principal: cents(100000n),
          fixedInstallmentCents: cents(50000n),
          installmentCount: 3,
          scheduledPrepaymentCents: cents(1000n),
          prepaymentPositions: [position],
        }),
      ).toThrow(ScheduleError);
    }
  });
  it("erro para principal ou valores inválidos e para parcela que não cobre o principal", () => {
    const base = {
      principal: cents(100000n),
      fixedInstallmentCents: cents(50000n),
      installmentCount: 2,
      scheduledPrepaymentCents: cents(0n),
      prepaymentPositions: [] as number[],
    };
    expect(() => generateScheduleWithScheduledPrepayment({ ...base, principal: cents(0n) })).toThrow(ScheduleError);
    expect(() => generateScheduleWithScheduledPrepayment({ ...base, fixedInstallmentCents: cents(0n) })).toThrow(
      ScheduleError,
    );
    expect(() => generateScheduleWithScheduledPrepayment({ ...base, scheduledPrepaymentCents: cents(-1n) })).toThrow(
      ScheduleError,
    );
    expect(() => generateScheduleWithScheduledPrepayment({ ...base, fixedInstallmentCents: cents(40000n) })).toThrow(
      ScheduleError,
    );
  });
});

describe("normalizePrepaymentPositions", () => {
  it("lists the multiples of N up to the installment count", () => {
    expect(normalizePrepaymentPositions(2, 6)).toEqual([2, 4, 6]);
    expect(normalizePrepaymentPositions(4, 6)).toEqual([4]);
    expect(normalizePrepaymentPositions(1, 3)).toEqual([1, 2, 3]);
  });

  it("returns an empty list when N is above the installment count", () => {
    expect(normalizePrepaymentPositions(7, 6)).toEqual([]);
  });

  it("refuses a periodicity below 1 or not an integer", () => {
    expect(() => normalizePrepaymentPositions(0, 6)).toThrow(ScheduleError);
    expect(() => normalizePrepaymentPositions(1.5, 6)).toThrow(ScheduleError);
  });
});
