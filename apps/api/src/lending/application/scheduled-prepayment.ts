import {
  cents,
  generateDueDates,
  generateScheduleWithScheduledPrepayment,
  isoDate,
  normalizePrepaymentPositions,
  ScheduleError,
  type Frequency,
  type ScheduledPrepaymentSchedule,
} from "@pilla/finance";
import {
  scheduledPrepaymentIssues,
  type CreateLoanRequest,
  type RenegotiateLoanRequest,
  type SimulateLoanRequest,
  type UpdateLoanRequest,
} from "@pilla/schemas";
import { ProblemException } from "../../core/http/problem-exception";
import type { LoanDraftChanges } from "../infra/loan-repository";
import type { LoanRow } from "../infra/schema";

/** Tipo "Parcelado com reforços programados" (RFC-009): o cronograma é fechado, com N parcelas gravadas. */
export const SCHEDULED_PREPAYMENT_TYPE = "INSTALLMENT_SCHEDULED_PREPAYMENT";

export function isScheduledPrepayment(loan: Pick<LoanRow, "type">): boolean {
  return loan.type === SCHEDULED_PREPAYMENT_TYPE;
}

/** Condições congeladas do contrato que entram no cálculo (RFC-009 §3.1). */
export type ScheduledTerms = {
  principalCents: number;
  fixedInstallmentCents: number;
  installmentCount: number;
  scheduledPrepaymentCents: number;
  prepaymentEveryPeriods: number | null;
  prepaymentPositions: readonly number[] | null;
};

const invalid = (field: string, message: string): ProblemException =>
  new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [{ field, message }]);

/** Condições do contrato gravado; os CHECKs do banco garantem a presença, aqui só se estreita o tipo. */
export function scheduledTermsOfRow(
  row: Pick<
    LoanRow,
    | "principalCents"
    | "fixedInstallmentCents"
    | "installmentCount"
    | "scheduledPrepaymentCents"
    | "prepaymentEveryPeriods"
    | "prepaymentPositions"
  >,
): ScheduledTerms {
  const { fixedInstallmentCents, installmentCount, scheduledPrepaymentCents } = row;
  if (fixedInstallmentCents === null || installmentCount === null || scheduledPrepaymentCents === null) {
    throw new ProblemException("INTERNAL_ERROR", "Contrato com reforço programado incompleto.");
  }
  return {
    principalCents: row.principalCents,
    fixedInstallmentCents,
    installmentCount,
    scheduledPrepaymentCents,
    prepaymentEveryPeriods: row.prepaymentEveryPeriods,
    prepaymentPositions: row.prepaymentPositions,
  };
}

/** Condições de um pedido de simulação ou criação (o esquema já exige os campos da modalidade). */
export function scheduledTermsOfRequest(request: SimulateLoanRequest | CreateLoanRequest): ScheduledTerms {
  const { installmentCount, fixedInstallmentCents, scheduledPrepaymentCents } = request;
  if (installmentCount === undefined || fixedInstallmentCents === undefined || scheduledPrepaymentCents === undefined) {
    throw invalid("type", "Informe parcelas, parcela fixa e reforço programado.");
  }
  return {
    principalCents: request.principalCents,
    fixedInstallmentCents,
    installmentCount,
    scheduledPrepaymentCents,
    prepaymentEveryPeriods: request.prepaymentEveryPeriods ?? null,
    prepaymentPositions: request.prepaymentPositions ?? null,
  };
}

/**
 * Condições do contrato novo de uma renegociação (RFC-009 §3.8): o principal é o saldo devedor da origem, calculado
 * no servidor; o resto vem do pedido. Repete a validação cruzada da criação, agora com o principal conhecido.
 */
export function scheduledTermsOfRollover(request: RolloverScheduledRequest, principalCents: number): ScheduledTerms {
  const issues = scheduledPrepaymentIssues({ ...request, principalCents });
  const { installmentCount, fixedInstallmentCents, scheduledPrepaymentCents } = request;
  // as pendências já cobrem campo ausente; o teste de tipo só estreita para o compilador
  if (
    issues.length > 0 ||
    installmentCount === undefined ||
    fixedInstallmentCents === undefined ||
    scheduledPrepaymentCents === undefined
  ) {
    throw invalid("type", issues.join(" "));
  }
  return {
    principalCents,
    fixedInstallmentCents,
    installmentCount,
    scheduledPrepaymentCents,
    prepaymentEveryPeriods: request.prepaymentEveryPeriods ?? null,
    prepaymentPositions: request.prepaymentPositions ?? null,
  };
}

/** Pedido de renovação ou renegociação: só a renegociação traz os campos do reforço (todos opcionais aqui). */
type RolloverScheduledRequest = Pick<
  RenegotiateLoanRequest,
  | "installmentCount"
  | "fixedInstallmentCents"
  | "scheduledPrepaymentCents"
  | "prepaymentEveryPeriods"
  | "prepaymentPositions"
  | "referenceRateBps"
>;

/** Campos do reforço gravados no contrato novo da renegociação (a taxa equivalente vem de `scheduledPricing`). */
export function scheduledFieldsOfRollover(
  request: RolloverScheduledRequest,
  scheduled: ScheduledTerms,
): LoanDraftChanges {
  const reference = request.referenceRateBps;
  return {
    fixedInstallmentCents: scheduled.fixedInstallmentCents,
    scheduledPrepaymentCents: scheduled.scheduledPrepaymentCents,
    ...(scheduled.prepaymentEveryPeriods === null ? {} : { prepaymentEveryPeriods: scheduled.prepaymentEveryPeriods }),
    ...(scheduled.prepaymentPositions === null ? {} : { prepaymentPositions: [...scheduled.prepaymentPositions] }),
    ...(reference === undefined ? {} : { referenceRateBps: reference }),
  };
}

/** Posições de reforço já ordenadas: a lista informada, ou os múltiplos de N (RFC-009 §3.1). */
export function positionsOf(terms: ScheduledTerms): number[] {
  const positions =
    terms.prepaymentPositions !== null
      ? [...terms.prepaymentPositions].sort((a, b) => a - b)
      : normalizePrepaymentPositions(terms.prepaymentEveryPeriods ?? 0, terms.installmentCount);
  if (positions.length === 0) throw invalid("prepaymentEveryPeriods", "O reforço não cai em nenhuma parcela.");
  return positions;
}

/** Cronograma sem datas (RN-CP03, RN-CP10): `@pilla/finance` faz a conta; erro do motor vira erro de campo. */
export function scheduledScheduleOf(terms: ScheduledTerms): ScheduledPrepaymentSchedule {
  try {
    return generateScheduleWithScheduledPrepayment({
      principal: cents(BigInt(terms.principalCents)),
      fixedInstallmentCents: cents(BigInt(terms.fixedInstallmentCents)),
      installmentCount: terms.installmentCount,
      scheduledPrepaymentCents: cents(BigInt(terms.scheduledPrepaymentCents)),
      prepaymentPositions: positionsOf(terms),
    });
  } catch (error) {
    if (!(error instanceof ScheduleError)) throw error;
    throw invalid("fixedInstallmentCents", "A parcela fixa não cobre o valor emprestado.");
  }
}

/** Taxa equivalente (bps) gravada no contrato e usada como `monthlyInterestRateBps` (premissa P1). */
export function equivalentRateOf(terms: ScheduledTerms): number {
  return Number(scheduledScheduleOf(terms).equivalentRateBps);
}

export type ScheduledLine = {
  number: number;
  dueDate: string;
  fixedCents: number;
  prepaymentCents: number;
  totalCents: number;
  principalCents: number;
  interestCents: number;
};

/** Cronograma com datas: `generateDueDates` e as linhas do motor, juntas por posição (RFC-009 §3.5). */
export function scheduledLinesOf(
  terms: ScheduledTerms,
  dates: { firstDueDate: string; frequency: Frequency; disbursementDate: string },
): { lines: ScheduledLine[]; schedule: ScheduledPrepaymentSchedule } {
  const schedule = scheduledScheduleOf(terms);
  let dueDates: string[];
  try {
    dueDates = generateDueDates({
      firstDueDate: isoDate(dates.firstDueDate),
      frequency: dates.frequency,
      count: terms.installmentCount,
      disbursementDate: isoDate(dates.disbursementDate),
    });
  } catch {
    // o único erro do gerador de datas é o vencimento que não passa do desembolso
    throw invalid("firstDueDate", "O primeiro vencimento deve ser posterior ao desembolso.");
  }
  // o gerador e o motor recebem o mesmo N: as duas listas têm o mesmo tamanho e a mesma ordem
  const lines = schedule.rows.map((row, index): ScheduledLine => ({
    number: row.number,
    dueDate: String(dueDates[index]),
    fixedCents: Number(row.fixedCents),
    prepaymentCents: Number(row.prepaymentCents),
    totalCents: Number(row.totalCents),
    principalCents: Number(row.principalCents),
    interestCents: Number(row.interestCents),
  }));
  return { lines, schedule };
}

/** Campos do contrato só desta modalidade (nulos nos outros tipos, CHECK `loans_type_fields_check`). */
const NO_SCHEDULED_FIELDS = {
  fixedInstallmentCents: null,
  scheduledPrepaymentCents: null,
  prepaymentEveryPeriods: null,
  prepaymentPositions: null,
  equivalentRateBps: null,
  referenceRateBps: null,
} as const;

/** Campos gravados na criação: parcela fixa, reforço, periodicidade (como informada, ADR-0005) e taxa de referência. */
export function createScheduledFields(request: CreateLoanRequest, scheduled: ScheduledTerms): LoanDraftChanges {
  return {
    fixedInstallmentCents: scheduled.fixedInstallmentCents,
    scheduledPrepaymentCents: scheduled.scheduledPrepaymentCents,
    ...(request.prepaymentEveryPeriods === undefined ? {} : { prepaymentEveryPeriods: request.prepaymentEveryPeriods }),
    ...(request.prepaymentPositions === undefined ? {} : { prepaymentPositions: [...request.prepaymentPositions] }),
    ...(request.referenceRateBps === undefined ? {} : { referenceRateBps: request.referenceRateBps }),
  };
}

const SCHEDULED_REQUEST_KEYS = [
  "scheduledPrepaymentCents",
  "prepaymentEveryPeriods",
  "prepaymentPositions",
  "referenceRateBps",
] as const;

/** Edição de rascunho: o que gravar nos campos do reforço programado e o preço (taxa equivalente recalculada). */
export function scheduledChangesOf(current: LoanRow, request: UpdateLoanRequest): LoanDraftChanges {
  const type = request.type ?? current.type;
  const wasScheduled = isScheduledPrepayment(current);
  if (type !== SCHEDULED_PREPAYMENT_TYPE) {
    const foreign = SCHEDULED_REQUEST_KEYS.find((key) => request[key] !== undefined);
    if (foreign !== undefined) throw invalid(foreign, "Só vale em parcelado com reforços programados.");
    return wasScheduled ? { ...NO_SCHEDULED_FIELDS } : {};
  }
  for (const field of ["monthlyInterestRateBps", "installmentAmountCents", "interestBase"] as const) {
    if (request[field] !== undefined) throw invalid(field, "Não vale em parcelado com reforços programados.");
  }
  const everyRequested = request.prepaymentEveryPeriods !== undefined;
  const positionsRequested = request.prepaymentPositions !== undefined;
  const every = positionsRequested ? null : (request.prepaymentEveryPeriods ?? current.prepaymentEveryPeriods);
  const positions = everyRequested ? null : (request.prepaymentPositions ?? current.prepaymentPositions);
  const merged = {
    principalCents: request.principalCents ?? current.principalCents,
    installmentCount: request.installmentCount ?? current.installmentCount,
    fixedInstallmentCents: request.fixedInstallmentCents ?? current.fixedInstallmentCents,
    scheduledPrepaymentCents: request.scheduledPrepaymentCents ?? current.scheduledPrepaymentCents,
    prepaymentEveryPeriods: every,
    prepaymentPositions: positions === null ? null : [...positions],
  };
  const issues = scheduledPrepaymentIssues({
    principalCents: merged.principalCents,
    installmentCount: merged.installmentCount ?? undefined,
    fixedInstallmentCents: merged.fixedInstallmentCents ?? undefined,
    scheduledPrepaymentCents: merged.scheduledPrepaymentCents ?? undefined,
    prepaymentEveryPeriods: every ?? undefined,
    prepaymentPositions: positions ?? undefined,
  });
  if (everyRequested && positionsRequested)
    issues.push("Informe a periodicidade do reforço ou a lista de posições, e não os dois.");
  if (issues.length > 0) {
    throw new ProblemException(
      "VALIDATION_FAILED",
      "Dados inválidos.",
      issues.map((message) => ({ field: "scheduledPrepaymentCents", message })),
    );
  }
  const terms = scheduledTermsOfRow(merged);
  const equivalentRateBps = equivalentRateOf(terms);
  return {
    fixedInstallmentCents: terms.fixedInstallmentCents,
    scheduledPrepaymentCents: terms.scheduledPrepaymentCents,
    prepaymentEveryPeriods: every,
    prepaymentPositions: positions === null ? null : [...positions],
    equivalentRateBps,
    monthlyInterestRateBps: equivalentRateBps,
    installmentAmountCents: null,
    ...(request.referenceRateBps === undefined ? {} : { referenceRateBps: request.referenceRateBps }),
  };
}
