import {
  bps,
  cents,
  generateSchedule,
  isoDate,
  projectOpenEnded,
  firstPeriodInterest,
  rateFromInstallment,
} from "@pilla/finance";
import type {
  Bps,
  Cents,
  Frequency,
  InterestBase,
  IsoDate,
  OpenEndedProjection,
  OpenEndedTerms,
  ScheduledInstallment,
} from "@pilla/finance";
import type { SimulateLoanRequest } from "@pilla/schemas";

/** Periodicidades do esboço da tela (PRD-001 RF-10) com os exemplos da RN-C04. */
export type FrequencyPreset = "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "BIMONTHLY";

/** Resultado da simulação (RF-10): juros, total a receber, valor da parcela e cronograma. */
export interface SimulationResult {
  readonly interest: Cents;
  readonly total: Cents;
  readonly installmentAmount: Cents;
  /** taxa ao mês: a informada ou, no contrato pela parcela, a calculada (juros ÷ principal ÷ períodos) */
  readonly monthlyRate: Bps;
  readonly schedule: readonly ScheduledInstallment[];
}

/**
 * Periodicidade do motor para cada opção da tela (RN-C04): WEEKLY a cada 7 dias, BIWEEKLY a cada 15 dias,
 * MONTHLY a cada 1 mês, BIMONTHLY a cada 2 meses.
 */
export function frequencyOf(preset: FrequencyPreset): Frequency {
  switch (preset) {
    case "WEEKLY":
      return { unit: "DAY", interval: 7 };
    case "BIWEEKLY":
      return { unit: "DAY", interval: 15 };
    case "MONTHLY":
      return { unit: "MONTH", interval: 1 };
    case "BIMONTHLY":
      return { unit: "MONTH", interval: 2 };
  }
}

/**
 * Simulação no navegador (ADR-0013, RF-10), sem gravar: gera o cronograma com `generateSchedule` de `@pilla/finance`,
 * sempre do tipo INSTALLMENT com `count` = `installmentCount` (SINGLE_PAYMENT já chega com 1 parcela, RFC-002
 * §3.4), passo de arredondamento de R$ 5,00 (RN-C03). `disbursementDate` vem por parâmetro (RFC-002:
 * nada de relógio dentro do cálculo). `interest` é a soma dos juros das parcelas, `total` a soma das parcelas e
 * `installmentAmount` o valor de cada parcela, o mesmo em todas (RN-C03). Erros do motor (ex.: 1º vencimento não
 * posterior ao desembolso, RN-C04) sobem sem tratamento.
 */
export function simulate(
  request: SimulateLoanRequest,
  disbursementDate: IsoDate,
  roundingStep?: Cents,
): SimulationResult {
  const installmentCount = request.installmentCount;
  if (installmentCount === undefined) throw new Error("installmentCount is required for a closed schedule");
  const principal = cents(BigInt(request.principalCents));
  // Pela parcela: total = parcela × n, sem arredondar ao passo; a taxa é só a calculada para mostrar.
  const fixed =
    request.installmentAmountCents === undefined ? undefined : cents(BigInt(request.installmentAmountCents));
  const monthlyRate =
    fixed === undefined
      ? bps(BigInt(request.monthlyInterestRateBps ?? 0))
      : rateFromInstallment(principal, fixed, installmentCount, request.frequency);
  const step = roundingStep ?? cents(500n);
  const schedule = generateSchedule({
    type: "INSTALLMENT",
    count: installmentCount,
    principal,
    monthlyInterestRate: monthlyRate,
    ...(fixed === undefined ? {} : { installmentAmount: fixed }),
    firstDueDate: isoDate(request.firstDueDate),
    frequency: request.frequency,
    disbursementDate,
    // RN-C03: arredondamento comercial em passos de R$ 5,00
    roundingStep: step,
  });

  const interest = cents(schedule.reduce((acc, line) => acc + line.interest, 0n));
  const total = cents(schedule.reduce((acc, line) => acc + line.total, 0n));
  // RN-C03: todas as parcelas têm o mesmo valor
  const installmentAmount = cents(total / BigInt(installmentCount));

  return { interest, total, installmentAmount, monthlyRate, schedule };
}

/** Simulação de "Juros mensais com reforço" (RFC-006 §3.9, RF-19): A e B lado a lado, sem reforço. */
export interface OpenEndedSimulationResult {
  readonly firstPeriodInterest: Cents;
  readonly projections: Readonly<Record<InterestBase, OpenEndedProjection>>;
}

/**
 * Projeta o contrato aberto pelas duas bases de juros, no navegador (ADR-0013). `request` precisa ter
 * `fixedInstallmentCents`; os erros do motor sobem sem tratamento.
 */
export function simulateOpenEnded(
  request: SimulateLoanRequest,
  disbursementDate: IsoDate,
  roundingStep?: Cents,
): OpenEndedSimulationResult {
  if (request.fixedInstallmentCents === undefined) throw new Error("fixedInstallmentCents is required");
  const step = roundingStep ?? cents(500n);
  const terms = (interestBase: InterestBase): OpenEndedTerms => ({
    principal: cents(BigInt(request.principalCents)),
    monthlyInterestRate: bps(BigInt(request.monthlyInterestRateBps ?? 0)),
    fixedInstallment: cents(BigInt(request.fixedInstallmentCents ?? 0)),
    interestBase,
    frequency: request.frequency,
    firstDueDate: isoDate(request.firstDueDate),
    disbursementDate,
    roundingStep: step,
  });
  const facts = { scheduledPrincipal: [], prepaidPrincipal: [], scheduledPrincipalSinceLastPrepayment: cents(0n) };
  return {
    firstPeriodInterest: firstPeriodInterest(terms("CURRENT_BALANCE")),
    projections: {
      CURRENT_BALANCE: projectOpenEnded(terms("CURRENT_BALANCE"), facts, 1),
      BASE_DEBT: projectOpenEnded(terms("BASE_DEBT"), facts, 1),
    },
  };
}
