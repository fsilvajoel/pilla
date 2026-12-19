import { cents, formatReais, parseReais } from "@pilla/finance";
import { amendLoanRequest, normalizeDecimalText, updateLoanRequest } from "@pilla/schemas";
import type { AmendLoanRequest, LoanDetailResponse, UpdateLoanRequest } from "@pilla/schemas";
import { FormInputError, normalizeSimulationValues, toSimulateRequest } from "@/lib/simulation-form";
import type { SimulationFormValues } from "@/lib/simulation-form";
import { frequencyOf } from "@/lib/simulation";
import type { FrequencyPreset } from "@/lib/simulation";
import { positionsFromEvery } from "@/lib/prepayment-positions";
import { scheduledPrepaymentDetailOf } from "@/lib/scheduled-prepayment-detail";

/** Campos da edição do rascunho como o ADMIN digita (E10-T21); `internalNotes` vazio = não alterar. */
export interface EditLoanFormValues extends SimulationFormValues {
  readonly lateFee: string;
  readonly lateInterest: string;
  readonly gracePeriodDays: string;
  readonly internalNotes: string;
}

const PRESETS: readonly FrequencyPreset[] = ["WEEKLY", "BIWEEKLY", "MONTHLY", "BIMONTHLY"];

/** Opção da tela que corresponde à periodicidade do contrato; sem correspondência, MONTHLY. */
export function presetOfFrequency(frequency: LoanDetailResponse["frequency"]): FrequencyPreset {
  return (
    PRESETS.find((preset) => {
      const candidate = frequencyOf(preset);
      return candidate.unit === frequency.unit && candidate.interval === frequency.interval;
    }) ?? "MONTHLY"
  );
}

function bpsText(bps: number): string {
  return formatReais(cents(BigInt(bps)));
}

/** Valores iniciais do formulário a partir do detalhe do contrato (as observações internas não vêm no detalhe). */
export function editLoanFormDefaults(loan: LoanDetailResponse): EditLoanFormValues {
  return { ...baseDefaults(loan), ...scheduledDefaults(loan) };
}

/** Campos do reforço programado a partir do detalhe; vazio nas outras modalidades. */
function scheduledDefaults(loan: LoanDetailResponse): Partial<EditLoanFormValues> {
  const detail = scheduledPrepaymentDetailOf(loan);
  if (detail === null) return {};
  const { terms, referenceRateBps } = detail;
  const { mode, every, positions } = periodicityDefaults(terms, loan.installmentCount ?? 0);
  return {
    type: "INSTALLMENT_SCHEDULED_PREPAYMENT",
    fixedInstallment: formatReais(cents(BigInt(terms.fixedInstallmentCents))),
    prepaymentAmount: formatReais(cents(BigInt(terms.scheduledPrepaymentCents))),
    prepaymentMode: mode,
    prepaymentEvery: every,
    prepaymentPositions: positions,
    referenceRate: referenceRateBps === null ? "" : bpsText(referenceRateBps),
  };
}

/**
 * Periodicidade do reforço no formulário: "a cada N meses" (informado, ou lista que seja `[N, 2N, ...]` até o
 * prazo). Lista irregular fica em modo "POSITIONS": a tela só avisa e preserva os meses.
 */
function periodicityDefaults(
  terms: {
    readonly prepaymentEveryPeriods?: number | undefined;
    readonly prepaymentPositions?: readonly number[] | undefined;
  },
  installmentCount: number,
): { readonly mode: "EVERY" | "POSITIONS"; readonly every: string; readonly positions: string } {
  const list = terms.prepaymentPositions;
  if (list === undefined) {
    return {
      mode: "EVERY",
      every: terms.prepaymentEveryPeriods === undefined ? "" : String(terms.prepaymentEveryPeriods),
      positions: "",
    };
  }
  const sorted = [...list].sort((a, b) => a - b);
  const step = sorted[0];
  const regular = step !== undefined && positionsFromEvery(step, installmentCount).join(",") === sorted.join(",");
  return regular
    ? { mode: "EVERY", every: String(step), positions: "" }
    : { mode: "POSITIONS", every: "", positions: sorted.join(", ") };
}

function baseDefaults(loan: LoanDetailResponse): EditLoanFormValues {
  return {
    amount: formatReais(cents(BigInt(loan.principalCents))),
    monthlyRate: bpsText(loan.monthlyInterestRateBps),
    pricing: loan.installmentAmountCents === null ? "RATE" : "INSTALLMENT",
    installmentAmount:
      loan.installmentAmountCents === null ? "" : formatReais(cents(BigInt(loan.installmentAmountCents))),
    installmentCount: String(loan.installmentCount),
    frequency: presetOfFrequency(loan.frequency),
    firstDueDate: loan.firstDueDate,
    lateFee: bpsText(loan.lateFeeBps),
    lateInterest: bpsText(loan.lateInterestMonthlyBps),
    gracePeriodDays: String(loan.gracePeriodDays),
    internalNotes: "",
  };
}

/**
 * Converte os campos no corpo de PATCH /loans/{id}. O tipo do contrato não muda; em SINGLE_PAYMENT o nº de
 * parcelas fica de fora (é sempre 1). Texto fora do formato lança MoneyError, FormInputError ou ZodError.
 */
export function toUpdateLoanRequest(values: EditLoanFormValues, type: LoanDetailResponse["type"]): UpdateLoanRequest {
  if (type === "INSTALLMENT_SCHEDULED_PREPAYMENT") return toScheduledUpdateRequest(values);
  const base = toSimulateRequest(
    normalizeSimulationValues({
      ...values,
      installmentCount: type === "INSTALLMENT" ? values.installmentCount : "1",
    }),
  );
  return updateLoanRequest.parse({
    principalCents: base.principalCents,
    // taxa OU parcela, nunca os dois (o servidor recalcula a taxa quando vem a parcela)
    ...(base.monthlyInterestRateBps === undefined ? {} : { monthlyInterestRateBps: base.monthlyInterestRateBps }),
    ...(base.installmentAmountCents === undefined ? {} : { installmentAmountCents: base.installmentAmountCents }),
    ...(type === "INSTALLMENT" ? { installmentCount: base.installmentCount } : {}),
    frequency: base.frequency,
    firstDueDate: base.firstDueDate,
    lateFeeBps: Number(parseReais(normalizeDecimalText(values.lateFee))),
    lateInterestMonthlyBps: Number(parseReais(normalizeDecimalText(values.lateInterest))),
    gracePeriodDays: Number(values.gracePeriodDays.trim()),
    ...(values.internalNotes === "" ? {} : { internalNotes: values.internalNotes }),
  });
}

/**
 * Corpo do PATCH para "Parcelado com reforços programados" (RF-204): parcela fixa, nº de parcelas, reforço e a
 * periodicidade dele, validados pela mesma regra da criação. Sem taxa nem valor de parcela (a taxa é calculada).
 */
function toScheduledUpdateRequest(values: EditLoanFormValues): UpdateLoanRequest {
  const base = toSimulateRequest(normalizeSimulationValues({ ...values, type: "INSTALLMENT_SCHEDULED_PREPAYMENT" }));
  if (base.type !== "INSTALLMENT_SCHEDULED_PREPAYMENT") throw new FormInputError("Modalidade inválida.");
  return updateLoanRequest.parse({
    principalCents: base.principalCents,
    installmentCount: base.installmentCount,
    fixedInstallmentCents: base.fixedInstallmentCents,
    scheduledPrepaymentCents: base.scheduledPrepaymentCents,
    ...(base.prepaymentEveryPeriods === undefined ? {} : { prepaymentEveryPeriods: base.prepaymentEveryPeriods }),
    ...(base.prepaymentPositions === undefined ? {} : { prepaymentPositions: base.prepaymentPositions }),
    ...(base.referenceRateBps === undefined ? {} : { referenceRateBps: base.referenceRateBps }),
    frequency: base.frequency,
    firstDueDate: base.firstDueDate,
    lateFeeBps: Number(parseReais(normalizeDecimalText(values.lateFee))),
    lateInterestMonthlyBps: Number(parseReais(normalizeDecimalText(values.lateInterest))),
    gracePeriodDays: Number(values.gracePeriodDays.trim()),
    ...(values.internalNotes === "" ? {} : { internalNotes: values.internalNotes }),
  });
}

/** Conta atual do desembolso do contrato ativo (vem de GET /loans/{id}/amendment). */
export type CurrentDisbursement = { readonly accountId: string | null };

/** O que a edição de contrato ativo tem além do rascunho; `personId` nulo = manter o cliente. */
export type AmendExtras = {
  readonly personId: string | null;
  readonly accountId: string;
  readonly disbursedAt: string;
};

/**
 * Corpo de POST /loans/{id}/amend (ADR-0022): o mesmo do rascunho mais a data do desembolso; cliente e conta só
 * quando mudam. Texto fora do formato lança como em `toUpdateLoanRequest`.
 */
export function toAmendLoanRequest(
  values: EditLoanFormValues,
  type: LoanDetailResponse["type"],
  current: CurrentDisbursement,
  extras: AmendExtras,
): AmendLoanRequest {
  return amendLoanRequest.parse({
    ...toUpdateLoanRequest(values, type),
    disbursedAt: extras.disbursedAt,
    ...(extras.personId === null ? {} : { personId: extras.personId }),
    ...(extras.accountId === current.accountId ? {} : { accountId: extras.accountId }),
  });
}
