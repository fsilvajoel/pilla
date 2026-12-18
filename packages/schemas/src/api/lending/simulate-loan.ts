// MÓDULO-MODELO da API (E2-T13, Claude). Cada corpo de requisição segue esta forma, um arquivo por rota.
import { z } from "zod";
import { bpsSchema, centsSchema, isoDateSchema, positiveCentsSchema } from "../../common";
import { scheduledPrepaymentFields, scheduledPrepaymentIssues } from "./scheduled-prepayment";

/**
 * Glossário: INSTALLMENT (parcelado, juros simples) · SINGLE_PAYMENT (parcela única) · INTEREST_ONLY (juros mensais
 * com reforço, contrato aberto, RFC-006) · INSTALLMENT_SCHEDULED_PREPAYMENT (parcela fixa + reforços
 * programados, PRD-005).
 */
export const loanTypeSchema = z.enum([
  "INSTALLMENT",
  "SINGLE_PAYMENT",
  "INTEREST_ONLY",
  "INSTALLMENT_SCHEDULED_PREPAYMENT",
]);
/** RFC-006 §3.3: "Saldo atual (A)" ou "Dívida base (B)". */
export const interestBaseSchema = z.enum(["CURRENT_BALANCE", "BASE_DEBT"]);
export type InterestBase = z.infer<typeof interestBaseSchema>;

type TermsShape = {
  readonly type: z.infer<typeof loanTypeSchema>;
  readonly installmentCount?: number | undefined;
  readonly monthlyInterestRateBps?: number | undefined;
  readonly installmentAmountCents?: number | undefined;
  readonly fixedInstallmentCents?: number | undefined;
  readonly interestBase?: InterestBase | undefined;
  readonly principalCents?: number | undefined;
  readonly scheduledPrepaymentCents?: number | undefined;
  readonly prepaymentEveryPeriods?: number | undefined;
  readonly prepaymentPositions?: readonly number[] | undefined;
  readonly referenceRateBps?: number | undefined;
};

const SCHEDULED_ONLY_FIELDS = [
  "scheduledPrepaymentCents",
  "prepaymentEveryPeriods",
  "prepaymentPositions",
  "referenceRateBps",
] as const;

/**
 * Contrato pela taxa OU pelo valor da parcela: exatamente um dos dois. Com a parcela, total = parcela × n,
 * juros = total − principal e a taxa é calculada (`rateFromInstallment` de `@pilla/finance`).
 */
export function hasRateXorInstallment(r: {
  monthlyInterestRateBps?: number | undefined;
  installmentAmountCents?: number | undefined;
}): boolean {
  return (r.monthlyInterestRateBps === undefined) !== (r.installmentAmountCents === undefined);
}
export const RATE_XOR_INSTALLMENT_MESSAGE = "Inform either monthlyInterestRateBps or installmentAmountCents, not both";

/**
 * Coerência entre modalidade e campos (RFC-006 §3.1): INTEREST_ONLY tem taxa, parcela fixa e sem nº de parcelas
 * (o modo "valor da parcela" não se aplica: a parcela dele é a `fixedInstallmentCents`); as outras têm nº de
 * parcelas (SINGLE_PAYMENT: 1), taxa OU valor da parcela e nenhum campo de juros mensais. `needsBase`: a
 * simulação mostra A e B lado a lado, então não leva a base. `inheritsRate`: a renegociação herda a taxa da origem.
 */
export function termsIssues(r: TermsShape, needsBase: boolean, inheritsRate = false): string[] {
  if (r.type === "INSTALLMENT_SCHEDULED_PREPAYMENT") {
    // parcela fixa + reforços: sem taxa nem valor de parcela (a taxa equivalente é calculada, RN-CP10) e sem base
    const issues: string[] = [];
    if (r.installmentCount === undefined) issues.push("installmentCount");
    if (r.fixedInstallmentCents === undefined) issues.push("fixedInstallmentCents");
    if (r.monthlyInterestRateBps !== undefined) issues.push("monthlyInterestRateBps");
    if (r.installmentAmountCents !== undefined) issues.push("installmentAmountCents");
    if (r.interestBase !== undefined) issues.push("interestBase");
    return issues;
  }
  const foreign = SCHEDULED_ONLY_FIELDS.filter((f) => r[f] !== undefined);
  if (foreign.length > 0) return [...foreign];
  if (r.type === "INTEREST_ONLY") {
    const issues: string[] = [];
    if (r.installmentCount !== undefined) issues.push("installmentCount");
    if (!inheritsRate && r.monthlyInterestRateBps === undefined) issues.push("monthlyInterestRateBps");
    if (r.installmentAmountCents !== undefined) issues.push("installmentAmountCents");
    if (r.fixedInstallmentCents === undefined) issues.push("fixedInstallmentCents");
    if (needsBase ? r.interestBase === undefined : r.interestBase !== undefined) issues.push("interestBase");
    return issues;
  }
  const issues: string[] = [];
  if (r.installmentCount === undefined || (r.type === "SINGLE_PAYMENT" && r.installmentCount !== 1)) {
    issues.push("installmentCount");
  }
  if (!hasRateXorInstallment(r)) issues.push("installmentAmountCents");
  if (r.fixedInstallmentCents !== undefined) issues.push("fixedInstallmentCents");
  if (r.interestBase !== undefined) issues.push("interestBase");
  return issues;
}

/** Aplica `termsIssues` como erros de esquema, um por campo. */
export function checkTerms(r: TermsShape, ctx: z.RefinementCtx, needsBase: boolean, inheritsRate = false): void {
  if (r.type === "INSTALLMENT_SCHEDULED_PREPAYMENT") {
    for (const field of termsIssues(r, needsBase, inheritsRate)) {
      ctx.addIssue({ code: "custom", path: [field], message: `${field} is not valid for ${r.type}` });
    }
    for (const message of scheduledPrepaymentIssues(r)) ctx.addIssue({ code: "custom", message });
    return;
  }
  for (const field of termsIssues(r, needsBase, inheritsRate)) {
    const message =
      field === "installmentAmountCents" && r.type !== "INTEREST_ONLY"
        ? RATE_XOR_INSTALLMENT_MESSAGE
        : `${field} is not valid for ${r.type}`;
    ctx.addIssue({ code: "custom", path: [field], message });
  }
}
/** Glossário: periodicidade `{ unit, interval }`; a cada `interval` dias ou meses. */
export const frequencySchema = z.strictObject({ unit: z.enum(["DAY", "MONTH"]), interval: z.int().positive() });

/** POST /loans/simulate (RFC-004 §3 lending, RF-10): calcula sem gravar. */
export const simulateLoanRequest = z
  .strictObject({
    type: loanTypeSchema,
    principalCents: positiveCentsSchema,
    /** obrigatória em INTEREST_ONLY; nas outras, taxa OU `installmentAmountCents` */
    monthlyInterestRateBps: bpsSchema.optional(),
    /** valor de cada parcela, no lugar da taxa (não vale em INTEREST_ONLY) */
    installmentAmountCents: positiveCentsSchema.optional(),
    installmentCount: z.int().positive().optional(),
    /** RFC-006: parcela fixa de INTEREST_ONLY (a simulação traz A e B). */
    fixedInstallmentCents: positiveCentsSchema.optional(),
    ...scheduledPrepaymentFields,
    frequency: frequencySchema,
    firstDueDate: isoDateSchema,
  })
  .superRefine((r, ctx) => {
    checkTerms(r, ctx, false);
  });
export type SimulateLoanRequest = z.infer<typeof simulateLoanRequest>;

/** Linha do cronograma (RFC-005 `installments`: total = principal + juros). */
export const scheduleLineSchema = z
  .strictObject({
    number: z.int().positive(),
    dueDate: isoDateSchema,
    principalCents: centsSchema,
    interestCents: centsSchema,
    totalCents: centsSchema,
  })
  .refine((l) => l.totalCents === l.principalCents + l.interestCents, {
    message: "totalCents must equal principalCents + interestCents",
    path: ["totalCents"],
  });

/** Projeção de um cronograma aberto (RFC-006 §3.9); `installmentCount` e os totais são nulos se não termina. */
export const openEndedProjectionSchema = z.strictObject({
  installments: z.array(scheduleLineSchema),
  installmentCount: z.int().nonnegative().nullable(),
  totalInterestCents: centsSchema.nullable(),
  payoffDate: isoDateSchema.nullable(),
  endless: z.boolean(),
  truncated: z.boolean(),
});
export type OpenEndedProjectionView = z.infer<typeof openEndedProjectionSchema>;

/** Bloco `openEnded` da simulação de INTEREST_ONLY: A e B lado a lado (RF-19). */
export const openEndedSimulationSchema = z.strictObject({
  firstPeriodInterestCents: centsSchema,
  projections: z.strictObject({
    CURRENT_BALANCE: openEndedProjectionSchema,
    BASE_DEBT: openEndedProjectionSchema,
  }),
});
export type OpenEndedSimulation = z.infer<typeof openEndedSimulationSchema>;

/** Linha do cronograma de "parcela fixa + reforços programados" (RFC-009 §3.4): fixo, reforço e total do mês. */
export const scheduledPrepaymentLineSchema = z
  .strictObject({
    number: z.int().positive(),
    dueDate: isoDateSchema,
    fixedCents: positiveCentsSchema,
    prepaymentCents: centsSchema,
    totalCents: positiveCentsSchema,
    principalCents: centsSchema,
    interestCents: centsSchema,
  })
  .refine((l) => l.totalCents === l.fixedCents + l.prepaymentCents, {
    message: "totalCents must equal fixedCents + prepaymentCents",
    path: ["totalCents"],
  });

/** Bloco `scheduledPrepayment` da simulação (RFC-009 §3.4); nulo nos outros tipos. */
export const scheduledPrepaymentSimulationSchema = z.strictObject({
  lines: z.array(scheduledPrepaymentLineSchema).min(1),
  interestTotalCents: centsSchema,
  equivalentRateBps: bpsSchema,
  totalCents: centsSchema,
});
export type ScheduledPrepaymentSimulation = z.infer<typeof scheduledPrepaymentSimulationSchema>;

/** Resposta 200 de POST /loans/simulate (RFC-004 §5). */
export const simulateLoanResponse = z.strictObject({
  interestCents: centsSchema,
  totalCents: centsSchema,
  installmentAmountCents: centsSchema,
  periodRateBps: bpsSchema,
  /** em INTEREST_ONLY: só a 1ª parcela; o resto está em `openEnded`. */
  schedule: z.array(scheduleLineSchema).min(1),
  openEnded: openEndedSimulationSchema.nullable(),
  /** RFC-009 §3.4: nulo nos outros tipos; os campos acima seguem preenchidos (parcela fixa, taxa equivalente). */
  scheduledPrepayment: scheduledPrepaymentSimulationSchema.nullable().default(null),
});
export type SimulateLoanResponse = z.infer<typeof simulateLoanResponse>;
