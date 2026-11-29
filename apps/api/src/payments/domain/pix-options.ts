import {
  cents,
  daysBetween,
  lateChargesAt,
  openAmount,
  type IsoDate,
  type LateTerms,
  type OpenInstallment,
} from "@pilla/finance";
import type { PixChargeOption } from "@pilla/schemas";

/** Opção da cobrança com o valor e as parcelas que ela quita (E18 D3). */
export type PixOptionFigures = {
  readonly option: PixChargeOption;
  readonly amountCents: number;
  readonly installmentNumbers: readonly number[];
};

// Mesma ordem de `allocatePayment` (RFC-002 §3.6): mais antiga primeiro, empate pelo menor número.
function byAllocationOrder(a: OpenInstallment, b: OpenInstallment): number {
  return daysBetween(b.dueDate, a.dueDate) || a.number - b.number;
}

/**
 * Opções da cobrança Pix em `today` (E18 D3, RN-R02). O valor é o que a alocação cobra das parcelas escolhidas
 * (principal, juros e encargos de cada uma): como as escolhidas são sempre o começo da fila da alocação, pagar esse
 * valor no mesmo dia quita exatamente elas. `NEXT_INSTALLMENT` é a primeira da fila; `OVERDUE_TOTAL` são as vencidas
 * (vencimento antes de hoje) e só existe com duas ou mais.
 */
export function pixOptionsOf(
  installments: readonly OpenInstallment[],
  terms: LateTerms,
  today: IsoDate,
): PixOptionFigures[] {
  const payable = [...installments]
    .sort(byAllocationOrder)
    .map((installment) => ({
      installment,
      due: cents(openAmount(installment) + lateChargesAt(installment, terms, today)),
    }))
    .filter((item) => item.due > 0n);
  const first = payable[0];
  if (first === undefined) return [];
  const figures = (items: typeof payable, option: PixChargeOption): PixOptionFigures => ({
    option,
    amountCents: parseInt(items.reduce((total, item) => total + item.due, 0n).toString(), 10),
    installmentNumbers: items.map((item) => item.installment.number),
  });
  const options = [figures([first], "NEXT_INSTALLMENT")];
  const overdue = payable.filter((item) => daysBetween(item.installment.dueDate, today) > 0);
  if (overdue.length >= 2) options.push(figures(overdue, "OVERDUE_TOTAL"));
  return options;
}
