import { z } from "zod";
import { eventV1 } from "./envelope";
import { idSchema, positiveCentsSchema, reasonSchema } from "../common";
import {
  allocationSchema,
  allocationsAddUp,
  discountAllocationSchema,
  discountIsConsistent,
} from "./payment-confirmed";

export const paymentReversedPayload = z
  .strictObject({
    paymentId: idSchema,
    loanId: idSchema,
    accountId: idSchema,
    amountCents: positiveCentsSchema,
    allocations: z.array(allocationSchema),
    /** RFC-006: espelha o reforço do pagamento estornado (omitido quando zero). */
    prepaymentPrincipalCents: positiveCentsSchema.optional(),
    reason: reasonSchema,
    /** RFC-007: desconto estornado junto; `allocations` e `amountCents` continuam só dinheiro. */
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

/** RFC-004 §7: produtor payments; consumidores lending (reabertura), treasury (REVERSAL). */
export const paymentReversedV1 = eventV1("PaymentReversed", paymentReversedPayload);
export type PaymentReversedV1 = z.infer<typeof paymentReversedV1>;
