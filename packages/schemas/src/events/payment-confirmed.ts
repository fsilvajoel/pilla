// MÓDULO-MODELO (E2-T01, Claude). Os outros eventos seguem esta forma, um arquivo por evento.
import { z } from "zod";
import { centsSchema, idSchema, isoDateSchema, positiveCentsSchema } from "../common";
import { eventV1 } from "./envelope";

/** Quanto de um pagamento foi para cada componente de uma parcela (RN-T03). Reusado por PaymentReversed. */
export const allocationSchema = z.strictObject({
  installmentId: idSchema,
  lateChargesCents: centsSchema,
  interestCents: centsSchema,
  principalCents: centsSchema,
});

export type Allocation = z.infer<typeof allocationSchema>;
export function allocationsTotal(allocations: readonly Allocation[]): number {
  return allocations.reduce((sum, a) => sum + a.lateChargesCents + a.interestCents + a.principalCents, 0);
}

/**
 * RFC-006 §3.11: Σ alocações + reforço (alocação sem parcela, omitido quando zero) = valor; `allocations` pode ser
 * vazia só quando todo o valor foi reforço. Reusado por PaymentReversed.
 */
export function allocationsAddUp(p: {
  readonly amountCents: number;
  readonly allocations: readonly Allocation[];
  readonly prepaymentPrincipalCents?: number | undefined;
}): boolean {
  const covered = allocationsTotal(p.allocations) + (p.prepaymentPrincipalCents ?? 0);
  return covered === p.amountCents && (p.allocations.length > 0 || p.prepaymentPrincipalCents !== undefined);
}

/** RFC-007 §3.7: quanto do desconto abateu de cada parcela (principal nunca). Reusado por PaymentReversed. */
export const discountAllocationSchema = z.strictObject({
  installmentId: idSchema,
  lateChargesCents: centsSchema,
  interestCents: centsSchema,
});
export type DiscountAllocation = z.infer<typeof discountAllocationSchema>;
export function discountAllocationsTotal(allocations: readonly DiscountAllocation[]): number {
  return allocations.reduce((sum, a) => sum + a.lateChargesCents + a.interestCents, 0);
}

/** RFC-007: `discountCents` e `discountAllocations` vêm juntos e somam igual; ausentes, não há desconto. */
export function discountIsConsistent(p: {
  readonly discountCents?: number | undefined;
  readonly discountAllocations?: readonly DiscountAllocation[] | undefined;
}): boolean {
  if (p.discountCents === undefined || p.discountAllocations === undefined) {
    return p.discountCents === undefined && p.discountAllocations === undefined;
  }
  return discountAllocationsTotal(p.discountAllocations) === p.discountCents;
}

export const paymentConfirmedPayload = z
  .strictObject({
    paymentId: idSchema,
    loanId: idSchema,
    personId: idSchema,
    accountId: idSchema,
    paidAt: isoDateSchema,
    amountCents: positiveCentsSchema,
    allocations: z.array(allocationSchema),
    /** RFC-006: principal que abateu o não parcelado (inteiro > 0, omitido quando zero). */
    prepaymentPrincipalCents: positiveCentsSchema.optional(),
    isRecovery: z.boolean(),
    /** RFC-007: desconto da quitação; `allocations` e `amountCents` continuam só dinheiro. */
    discountCents: positiveCentsSchema.optional(),
    discountAllocations: z.array(discountAllocationSchema).min(1).optional(),
  })
  .refine(allocationsAddUp, {
    message: "allocations plus prepaymentPrincipalCents must sum to amountCents",
    path: ["allocations"],
  })
  .refine(discountIsConsistent, {
    message: "discountAllocations must sum to discountCents",
    path: ["discountAllocations"],
  });

/** RFC-004 §7: produtor payments; consumidores lending (quitação) e treasury (REPAYMENT por componente). */
export const paymentConfirmedV1 = eventV1("PaymentConfirmed", paymentConfirmedPayload);
export type PaymentConfirmedV1 = z.infer<typeof paymentConfirmedV1>;
