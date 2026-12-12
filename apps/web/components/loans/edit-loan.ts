import { cents, formatReais, parseReais } from "@pilla/finance";
import { amendLoanRequest, normalizeDecimalText, updateLoanRequest } from "@pilla/schemas";
import type { AmendLoanRequest, LoanDetailResponse, UpdateLoanRequest } from "@pilla/schemas";
import { normalizeSimulationValues, toSimulateRequest } from "@/lib/simulation-form";
import type { SimulationFormValues } from "@/lib/simulation-form";
import { frequencyOf } from "@/lib/simulation";
import type { FrequencyPreset } from "@/lib/simulation";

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
