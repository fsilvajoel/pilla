import { daysBetween, isoDate, type IsoDate } from "@pilla/finance";

/** A partir deste atraso, em dias corridos, o portal não gera Pix (decisão do Joel de 30/11). */
export const PIX_BLOCK_OVERDUE_DAYS = 5;

/**
 * O atraso de um contrato bloqueia o Pix de todos. `nextDueDate` é a parcela mais antiga em aberto; nula no contrato
 * quitado. Parcela futura nunca bloqueia.
 */
export function isPixBlocked(loans: readonly { readonly nextDueDate: string | null }[], today: IsoDate): boolean {
  return loans.some(
    ({ nextDueDate }) => nextDueDate !== null && daysBetween(isoDate(nextDueDate), today) >= PIX_BLOCK_OVERDUE_DAYS,
  );
}
