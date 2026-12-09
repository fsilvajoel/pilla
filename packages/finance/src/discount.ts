import { allocatePayment, AllocationError } from "./allocation";
import type { PaymentAllocation } from "./allocation";
import { lateChargesAt, payoffAmount } from "./balance";
import type { LateTerms, OpenInstallment } from "./balance";
import { daysBetween } from "./date";
import type { IsoDate } from "./date";
import type { Cents } from "./money";
import { cents } from "./money";

/** Quanto do desconto abateu de cada componente de uma parcela (principal nunca, RN-D02). */
export interface DiscountAllocation {
  readonly installmentNumber: number;
  readonly lateCharges: Cents;
  readonly interest: Cents;
}

export interface DiscountedPayoff {
  /** T: devido na data (principal + juros em aberto + encargos). */
  readonly totalDue: Cents;
  /** teto do desconto: juros em aberto + encargos na data. */
  readonly maxDiscount: Cents;
  /** só dinheiro; soma = A. */
  readonly payment: PaymentAllocation[];
  /** soma = D. */
  readonly discount: DiscountAllocation[];
}

export class DiscountError extends Error {
  constructor(readonly code: "INVALID_DISCOUNT" | "DISCOUNT_REQUIRES_PAYOFF" | "DISCOUNT_EXCEEDS_LIMIT") {
    super(code);
  }
}

const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);

/** Mais nova primeiro; mesmo vencimento → maior número (RN-D02). */
function newestFirst(a: OpenInstallment, b: OpenInstallment): number {
  return daysBetween(a.dueDate, b.dueDate) || b.number - a.number;
}

/** RN-D03: teto do desconto = Σ juros em aberto + Σ encargos na data `ref`. */
export function maxDiscount(installments: readonly OpenInstallment[], terms: LateTerms, ref: IsoDate): Cents {
  return cents(installments.reduce((total, i) => total + i.openInterest + lateChargesAt(i, terms, ref), 0n));
}

/**
 * RFC-007 §3.2 / RN-D01 a RN-D05. Quitação total com desconto: A + D = T. O desconto abate juros das parcelas
 * mais novas para as mais antigas (juros futuros primeiro), depois encargos na mesma ordem; nunca o principal.
 * Erros: INVALID_DISCOUNT (D <= 0), AllocationError INVALID_PAYMENT (A <= 0), DISCOUNT_REQUIRES_PAYOFF (A + D != T),
 * DISCOUNT_EXCEEDS_LIMIT (D > teto).
 */
export function allocatePayoffWithDiscount(
  amount: Cents,
  discount: Cents,
  installments: readonly OpenInstallment[],
  terms: LateTerms,
  ref: IsoDate,
): DiscountedPayoff {
  if (discount <= 0n) throw new DiscountError("INVALID_DISCOUNT");
  if (amount <= 0n) throw new AllocationError("INVALID_PAYMENT", "payment must be positive");
  const totalDue = payoffAmount(installments, terms, ref);
  if (amount + discount !== totalDue) throw new DiscountError("DISCOUNT_REQUIRES_PAYOFF");
  const ceiling = maxDiscount(installments, terms, ref);
  if (discount > ceiling) throw new DiscountError("DISCOUNT_EXCEEDS_LIMIT");

  const full = allocatePayment(totalDue, installments, terms, ref);
  const fullBy = new Map(full.map((a) => [a.installmentNumber, a]));
  const newest = [...installments].sort(newestFirst).flatMap((i) => fullBy.get(i.number) ?? []);

  let remaining: bigint = discount;
  const afterInterest = newest.map((a) => {
    const interest = min(remaining, a.interest);
    remaining -= interest;
    return { a, interest };
  });
  const rows = afterInterest.map(({ a, interest }) => {
    const lateCharges = min(remaining, a.lateCharges);
    remaining -= lateCharges;
    return { a, interest, lateCharges };
  });

  const payment: PaymentAllocation[] = [];
  const granted: DiscountAllocation[] = [];
  for (const { a, interest, lateCharges } of rows.reverse()) {
    const paidInterest = a.interest - interest;
    const paidCharges = a.lateCharges - lateCharges;
    if (paidInterest + paidCharges + a.principal > 0n) {
      payment.push({
        installmentNumber: a.installmentNumber,
        lateCharges: cents(paidCharges),
        interest: cents(paidInterest),
        principal: a.principal,
        status: "PAID",
      });
    }
    if (interest + lateCharges > 0n) {
      granted.push({
        installmentNumber: a.installmentNumber,
        lateCharges: cents(lateCharges),
        interest: cents(interest),
      });
    }
  }
  return { totalDue, maxDiscount: ceiling, payment, discount: granted };
}
