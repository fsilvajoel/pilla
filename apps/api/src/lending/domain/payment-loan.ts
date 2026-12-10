import type { LateTerms, OpenEndedTerms } from "@pilla/finance";
import type { LoanStatus } from "./loan-status";

/** Parcela do contrato como o módulo de pagamentos a enxerga (valores em centavos, sem linha do Drizzle). */
export type PaymentLoanInstallment = {
  readonly id: string;
  readonly number: number;
  readonly dueDate: string;
  readonly principalCents: number;
  readonly interestCents: number;
  /** Instante da gravação (`clock_timestamp()`): ordena a parcela frente a um reforço (RFC-006 §3.13). */
  readonly createdAt: Date;
};

/** Contrato como o módulo de pagamentos o enxerga (E11 D3). */
export type PaymentLoan = {
  readonly id: string;
  readonly loanNumber: string;
  readonly personId: string;
  readonly status: LoanStatus;
  /** Tipo do contrato (`INTEREST_ONLY` = juros mensais com reforço). */
  readonly type: string;
  readonly accountId: string | null;
  readonly disbursedAt: string | null;
  /** Contrato cujo `origin_loan_id` é este (renovação ou renegociação), quando houver. */
  readonly successorLoanId: string | null;
  readonly lateTerms: LateTerms;
  /** Condições de "Juros mensais com reforço" (RFC-006); nulo nos demais tipos e em rascunho sem desembolso. */
  readonly openEnded: OpenEndedTerms | null;
  readonly installments: readonly PaymentLoanInstallment[];
};
