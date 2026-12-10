import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  allocateOpenEndedPayment,
  allocatePayment,
  allocatePayoffWithDiscount,
  lateChargesAt,
  openEndedBalance,
  openAmount,
  cents,
  daysBetween,
  formatReais,
  isoDate,
  maxDiscount,
  type DiscountAllocation,
  type PaymentAllocation,
} from "@pilla/finance";
import {
  allocationPreviewResponse,
  type AllocationPreviewRequest,
  type AllocationPreviewResponse,
} from "@pilla/schemas";
import { ProblemException } from "../../core/http/problem-exception";
import { isClosedForPayments } from "../../lending/domain/loan-status";
import { openInstallmentsWithHistory } from "../../lending/public/open-installments";
import { loadLoanForPayment, type PaymentLoan } from "../../lending/public/loan-for-payment";
import { confirmedAllocationsByLoan, confirmedPrepaymentsByLoan } from "../public/confirmed-allocations";
import { openEndedPictureOf } from "./open-ended-picture";

function paidAtError(message: string): ProblemException {
  return new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [{ field: "paidAt", message }]);
}

function previewDiscount(item: DiscountAllocation, dueDates: ReadonlyMap<number, string>) {
  return {
    installmentNumber: item.installmentNumber,
    dueDate: dueDates.get(item.installmentNumber),
    lateChargesCents: Number(item.lateCharges),
    interestCents: Number(item.interest),
  };
}

/**
 * RN-D01 e RN-D03: confere A + D = T e D <= teto antes do cálculo (mesmas regras de `allocatePayoffWithDiscount`),
 * para devolver o código do catálogo (422) com o texto em pt-BR.
 */
function assertDiscountAllowed(amount: bigint, discount: bigint, totalDue: bigint, ceiling: bigint): void {
  if (amount + discount !== totalDue) {
    throw new ProblemException(
      "DISCOUNT_REQUIRES_PAYOFF",
      "O desconto só vale na quitação total: valor pago mais desconto deve ser igual ao devido na data.",
    );
  }
  if (discount > ceiling) {
    throw new ProblemException(
      "DISCOUNT_EXCEEDS_LIMIT",
      `O desconto não pode passar de R$ ${formatReais(cents(ceiling))} (juros + encargos).`,
    );
  }
}

/**
 * Prévia da alocação (RF-23, E11 D5 a D7): distribui o pagamento pelas parcelas em aberto com `allocatePayment`
 * na data do pagamento, sem gravar nada. A F02 e a F03 reaproveitam este caso de uso.
 */
export async function previewAllocation(
  db: PgDatabase<PgQueryResultHKT>,
  request: AllocationPreviewRequest,
  today: string,
): Promise<AllocationPreviewResponse> {
  const loan = await loadLoanForPayment(db, request.loanId);
  if (loan === null) throw new ProblemException("NOT_FOUND", "Recurso não encontrado.");
  return previewForLoan(db, loan, request, today);
}

/** Mesma prévia para um contrato já lido (a confirmação o lê travado, dentro da transação). */
export async function previewForLoan(
  db: PgDatabase<PgQueryResultHKT>,
  loan: PaymentLoan,
  request: AllocationPreviewRequest,
  today: string,
): Promise<AllocationPreviewResponse> {
  const discount = request.discountCents ?? 0;
  // RN-D07: sem desconto em contrato DRAFT ou WRITTEN_OFF (recuperação); vem antes de "fechado para pagamentos".
  if (discount > 0 && (loan.status === "DRAFT" || loan.status === "WRITTEN_OFF")) {
    throw new ProblemException("DISCOUNT_NOT_ALLOWED", "Este contrato não aceita desconto na quitação.");
  }
  const kind = request.kind ?? "REGULAR";
  if (kind === "PREPAYMENT" && loan.type !== "INTEREST_ONLY") {
    throw new ProblemException("PREPAYMENT_NOT_ALLOWED", "Reforço só vale em contrato de juros mensais.");
  }
  if (isClosedForPayments(loan.status)) {
    throw new ProblemException(
      "LOAN_CLOSED_FOR_PAYMENTS",
      "O contrato não aceita pagamentos.",
      undefined,
      loan.successorLoanId ?? undefined,
    );
  }
  const base = {
    loanId: loan.id,
    loanStatus: loan.status,
    paidAt: request.paidAt,
    amountCents: request.amountCents,
    isRecovery: loan.status === "WRITTEN_OFF",
  };
  // DRAFT não tem cronograma: só o formato foi validado; a distribuição existe na confirmação (D7).
  if (loan.status === "DRAFT") {
    return allocationPreviewResponse.parse({
      ...base,
      deferred: true,
      allocations: [],
      totals: { lateChargesCents: 0, interestCents: 0, principalCents: 0 },
      outstandingBeforeCents: null,
      outstandingAfterCents: null,
      paysOff: false,
      prepaymentPrincipalCents: 0,
      autoPrepayment: false,
      discountCents: 0,
      discountAllocations: [],
      totalDueCents: null,
      maxDiscountCents: null,
    });
  }
  const paidAt = isoDate(request.paidAt);
  // ACTIVE e WRITTEN_OFF sempre têm desembolso (CHECK loans_disbursed_at_check).
  if (loan.disbursedAt !== null && daysBetween(isoDate(loan.disbursedAt), paidAt) < 0) {
    throw paidAtError("A data não pode ser anterior ao desembolso.");
  }
  if (daysBetween(isoDate(today), paidAt) > 0) throw paidAtError("A data não pode ser futura.");
  const prepayments = loan.openEnded === null ? [] : await confirmedPrepaymentsByLoan(db, loan.id);
  const picture = openEndedPictureOf(loan, prepayments, today);
  const opens = openInstallmentsWithHistory(picture.installments, await confirmedAllocationsByLoan(db, loan.id));
  const unscheduled = picture.unscheduled;
  // RN-C25: em juros mensais o devido na data inclui o principal ainda não parcelado.
  const before = openEndedBalance(opens, unscheduled, loan.lateTerms, paidAt);
  const amount = cents(BigInt(request.amountCents));
  if (discount === 0 && amount > before) {
    throw new ProblemException("PAYMENT_EXCEEDS_BALANCE", "O valor é maior que o saldo devedor.");
  }
  // RFC-007 D-09: o teto cobre só juros e encargos das parcelas; o desconto nunca abate o não parcelado.
  const ceiling = maxDiscount(opens, loan.lateTerms, paidAt);
  const dueDates = new Map(opens.map((open) => [open.number, open.dueDate]));
  let cash: PaymentAllocation[];
  let prepayment = 0n;
  let discounted: ReturnType<typeof previewDiscount>[] = [];
  if (discount === 0) {
    if (loan.openEnded === null) {
      cash = allocatePayment(amount, opens, loan.lateTerms, paidAt);
    } else {
      const split = allocateOpenEndedPayment({
        amount,
        kind,
        installments: opens,
        unscheduledPrincipal: unscheduled,
        lateTerms: loan.lateTerms,
        paidAt,
      });
      cash = [...split.allocations];
      prepayment = split.prepaymentPrincipal;
    }
  } else {
    assertDiscountAllowed(amount, BigInt(discount), before, ceiling);
    // O principal não parcelado é pago por inteiro em dinheiro; o resto quita as parcelas com o desconto.
    const installmentsCash = cents(amount - unscheduled);
    prepayment = unscheduled;
    if (installmentsCash > 0n) {
      const payoff = allocatePayoffWithDiscount(
        installmentsCash,
        cents(BigInt(discount)),
        opens,
        loan.lateTerms,
        paidAt,
      );
      cash = payoff.payment;
      discounted = payoff.discount.map((item) => previewDiscount(item, dueDates));
    } else {
      // Só sobra o não parcelado em dinheiro: todos os juros e encargos das parcelas viram desconto.
      cash = [];
      discounted = opens
        .filter((open) => openAmount(open) > 0n || lateChargesAt(open, loan.lateTerms, paidAt) > 0n)
        .map((open) =>
          previewDiscount(
            {
              installmentNumber: open.number,
              lateCharges: cents(lateChargesAt(open, loan.lateTerms, paidAt)),
              interest: open.openInterest,
            },
            dueDates,
          ),
        );
    }
  }
  const allocations = cash.map((allocation) => ({
    installmentNumber: allocation.installmentNumber,
    dueDate: dueDates.get(allocation.installmentNumber),
    lateChargesCents: Number(allocation.lateCharges),
    interestCents: Number(allocation.interest),
    principalCents: Number(allocation.principal),
    installmentStatusAfter: allocation.status,
  }));
  const total = (pick: (item: (typeof allocations)[number]) => number): number =>
    allocations.reduce((sum, item) => sum + pick(item), 0);
  const after = Number(before - amount);
  return allocationPreviewResponse.parse({
    ...base,
    deferred: false,
    allocations,
    totals: {
      lateChargesCents: total((item) => item.lateChargesCents),
      interestCents: total((item) => item.interestCents),
      principalCents: total((item) => item.principalCents),
    },
    outstandingBeforeCents: Number(before),
    outstandingAfterCents: after,
    paysOff: loan.status === "ACTIVE" && after - discount === 0,
    prepaymentPrincipalCents: Number(prepayment),
    // RFC-006 §3.5: pagamento comum que passou das parcelas devidas e abateu o não parcelado.
    autoPrepayment: kind === "REGULAR" && prepayment > 0n,
    discountCents: discount,
    discountAllocations: discounted,
    totalDueCents: Number(before),
    maxDiscountCents: Number(ceiling),
  });
}
