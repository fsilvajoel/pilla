import { z } from "zod";
import { bpsSchema, centsSchema, idSchema, loanNumberSchema } from "../../common";

/** Quantos contratos ativos estão numa situação e quanto devem (saldo devedor, em centavos). */
export const portfolioStandingBucketSchema = z.strictObject({
  count: z.int().nonnegative(),
  outstandingCents: centsSchema,
});
export type PortfolioStandingBucket = z.infer<typeof portfolioStandingBucketSchema>;

/** Janela de "terminam em breve" do painel, em dias (E17 D4). */
export const ENDING_SOON_DAYS = 30;

/** RF-51: contratos de juros mensais; "só juros" há mais de 6 meses sem reforço (Q6). */
export const ONLY_INTEREST_MONTHS = 6;

export const dashboardOpenEndedSchema = z.strictObject({
  loanCount: z.int().nonnegative(),
  recurringInterestCents: centsSchema,
  prepaymentsThisMonth: z.strictObject({ count: z.int().nonnegative(), amountCents: centsSchema }),
  interestOnlyWithoutPrepayment: z.array(
    z.strictObject({
      loanId: idSchema,
      loanNumber: loanNumberSchema,
      personId: idSchema,
      monthsSinceLastPrepayment: z.int().nonnegative(),
    }),
  ),
});
export type DashboardOpenEnded = z.infer<typeof dashboardOpenEndedSchema>;

/** Resposta 200 de GET /dashboard/portfolio (E17-F02, D4): tudo calculado na data de hoje em Brasília (ADR-0005). */
export const dashboardPortfolioResponse = z.strictObject({
  standing: z.strictObject({
    current: portfolioStandingBucketSchema,
    partial: portfolioStandingBucketSchema,
    overdue: portfolioStandingBucketSchema,
  }),
  /** Saldo devedor em atraso ÷ saldo devedor total, em pontos-base, arredondado para baixo. */
  delinquencyBps: bpsSchema,
  /** Média, em dias inteiros (para baixo), do atraso das parcelas em atraso. */
  averageDaysOverdue: z.int().nonnegative(),
  paidOffThisMonth: z.strictObject({ count: z.int().nonnegative() }),
  endingSoon: z.strictObject({ count: z.int().nonnegative(), days: z.literal(ENDING_SOON_DAYS) }),
  openEnded: dashboardOpenEndedSchema,
});
export type DashboardPortfolioResponse = z.infer<typeof dashboardPortfolioResponse>;
