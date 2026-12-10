import type { PaymentFields, PaymentMethod } from "@pilla/schemas";
import { cents, formatReais, parseReais } from "@pilla/finance";
import { paymentFieldsSchema } from "@pilla/schemas";

/** Campos do pagamento como o ADMIN digita (RF-20). */
export interface PaymentFormValues {
  /** id da conta de destino (`GET /accounts`); a tela ligada à API (E11-F05) troca o campo por uma lista de contas */
  readonly accountId: string;
  /** data do pagamento "AAAA-MM-DD" (input type="date") */
  readonly paidAt: string;
  /** valor em reais, ex.: "1.150,00" */
  readonly amount: string;
  readonly method: PaymentMethod;
  /** reforço (RF-25): abate o principal não parcelado; sem ele, pagamento comum */
  readonly kind?: "REGULAR" | "PREPAYMENT";
  /** "Dar desconto" marcado (RF-24): só na quitação total, por ADMIN */
  readonly giveDiscount?: boolean;
  /** desconto em reais, ex.: "100,00" (RN-D02) */
  readonly discount?: string | undefined;
  /** motivo do desconto, 1 a 200 caracteres (RN-D04) */
  readonly discountReason?: string | undefined;
}

/**
 * Monta o pagamento do contrato `loanId` (RF-20). `amount` passa por `parseReais` de `@pilla/finance` ("1.150,00"
 * vira 115000) e os campos por `paymentFieldsSchema.parse`. Texto fora do formato lança MoneyError ou ZodError,
 * sem tratamento.
 */
export function toPaymentDraft(loanId: string, values: PaymentFormValues): PaymentFields {
  return paymentFieldsSchema.parse({
    loanId,
    accountId: values.accountId,
    paidAt: values.paidAt,
    amountCents: Number(parseReais(values.amount)),
    method: values.method,
    ...(values.kind === "PREPAYMENT" ? { kind: "PREPAYMENT" } : {}),
    ...(values.giveDiscount === true
      ? { discountCents: Number(parseReais(values.discount ?? "")), discountReason: values.discountReason ?? "" }
      : {}),
  });
}

/** Resultado da conferência do desconto digitado contra a cotação de quitação (RN-D02, RN-D03). */
export type DiscountCheck =
  | { readonly ok: true; readonly discountCents: number; readonly amountCents: number }
  | { readonly ok: false; readonly message: string | null };

/**
 * Confere o desconto digitado (RN-D02, RN-D03): positivo e até o teto (juros + encargos em aberto). Texto vazio não é
 * erro, só falta preencher (`message` nulo). Com desconto válido devolve também o valor a pagar (total menos desconto,
 * RN-D01); `totalDueCents` e `maxDiscountCents` vêm da cotação de quitação na data do pagamento.
 */
export function checkDiscount(totalDueCents: number, maxDiscountCents: number, discountText: string): DiscountCheck {
  if (discountText.trim() === "") return { ok: false, message: null };
  let discountCents: number;
  try {
    discountCents = Number(parseReais(discountText));
  } catch {
    return { ok: false, message: "Informe o desconto em reais, ex.: 100,00." };
  }
  if (discountCents <= 0) return { ok: false, message: "Informe o desconto em reais, ex.: 100,00." };
  if (discountCents > maxDiscountCents) {
    return {
      ok: false,
      message: `O desconto não pode passar de R$ ${formatReais(cents(BigInt(maxDiscountCents)))} (juros + encargos).`,
    };
  }
  return { ok: true, discountCents, amountCents: totalDueCents - discountCents };
}
