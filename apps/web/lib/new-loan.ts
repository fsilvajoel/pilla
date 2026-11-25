import { cents, formatReais, MoneyError, parseReais } from "@pilla/finance";
import { createLoanRequest } from "@pilla/schemas";
import type { CreateLoanRequest, DefaultTermsResponse } from "@pilla/schemas";
import { FormInputError, toSimulateRequest } from "./simulation-form";
import type { SimulationFormValues } from "./simulation-form";
import { ZodError } from "zod";

/** Campos do novo contrato como o ADMIN digita: os da simulação mais cliente, encargos e observações (RF-11, RF-41). */
export interface NewLoanFormValues extends SimulationFormValues {
  /** id de uma pessoa cadastrada, ou "" enquanto nada foi escolhido */
  readonly personId: string;
  /** multa em %, duas casas, ex.: "2,00" (= 200 bps) */
  readonly lateFee: string;
  /** mora ao mês em %, duas casas, ex.: "1,00" (= 100 bps) */
  readonly lateInterest: string;
  /** carência em dias, ex.: "0" */
  readonly gracePeriodDays: string;
  /** texto livre; "" = ausente */
  readonly internalNotes: string;
}

function bpsText(bps: number): string {
  return formatReais(cents(BigInt(bps)));
}

/**
 * Valores iniciais do formulário (RF-41: os parâmetros vêm preenchidos com o padrão e podem ser ajustados).
 * `monthlyRate`, `lateFee` e `lateInterest` são os bps do padrão escritos com `formatReais` de `@pilla/finance`
 * (633 bps vira "6,33"), `gracePeriodDays` é o número em texto, `frequency` é "MONTHLY" e os outros campos
 * (`amount`, `installmentCount`, `firstDueDate`, `personId`, `internalNotes`) começam como "".
 */
export function newLoanFormDefaults(defaults: DefaultTermsResponse): NewLoanFormValues {
  return {
    amount: "",
    monthlyRate: bpsText(defaults.suggestedMonthlyRateBps),
    installmentCount: "",
    frequency: "MONTHLY",
    firstDueDate: "",
    personId: "",
    lateFee: bpsText(defaults.lateFeeBps),
    lateInterest: bpsText(defaults.lateInterestMonthlyBps),
    gracePeriodDays: String(defaults.gracePeriodDays),
    internalNotes: "",
  };
}

const WHOLE = /^\d+$/;
const WHOLE_THOUSANDS = /^\d{1,3}(?:\.\d{3})+$/;
const ONE_DECIMAL = /^\d+,\d$/;
const DOT_DECIMAL = /^\d+\.\d{1,2}$/;

/**
 * Põe o texto de valor ou taxa no formato que `parseReais` exige (duas casas, vírgula) quando o ADMIN digita de
 * forma natural (DEF-013): "5000" e "5.000" viram "5000,00" e "5.000,00", "6,5" vira "6,50" e "6.5" (ponto com até
 * duas casas) vira "6,50". Qualquer outro texto passa como veio e continua sujeito às mesmas validações.
 */
export function normalizeDecimalText(text: string): string {
  const t = text.trim();
  if (WHOLE.test(t) || WHOLE_THOUSANDS.test(t)) return `${t},00`;
  if (ONE_DECIMAL.test(t)) return `${t}0`;
  if (DOT_DECIMAL.test(t)) {
    const [whole = "", frac = ""] = t.split(".");
    return `${whole},${frac.padEnd(2, "0")}`;
  }
  return t;
}

/**
 * Converte os campos no corpo de POST /loans (RF-11, decisões do Joel de 17/11). A parte da simulação vem de
 * `toSimulateRequest` de `./simulation-form`; `lateFee` e `lateInterest` passam por `parseReais` ("2,00" vira
 * 200), `gracePeriodDays` vira número, `internalNotes` vazio fica de fora, e o objeto inteiro passa por
 * `createLoanRequest.parse` de `@pilla/schemas`. Texto fora do formato lança MoneyError (de `parseReais`) ou
 * ZodError (do Zod), sem tratamento.
 */
export function toCreateLoanRequest(values: NewLoanFormValues): CreateLoanRequest {
  return createLoanRequest.parse({
    ...toSimulateRequest({
      ...values,
      amount: normalizeDecimalText(values.amount),
      monthlyRate: normalizeDecimalText(values.monthlyRate),
      installmentCount: values.installmentCount.trim(),
    }),
    personId: values.personId,
    lateFeeBps: Number(parseReais(normalizeDecimalText(values.lateFee))),
    lateInterestMonthlyBps: Number(parseReais(normalizeDecimalText(values.lateInterest))),
    gracePeriodDays: Number(values.gracePeriodDays.trim()),
    ...(values.internalNotes === "" ? {} : { internalNotes: values.internalNotes }),
  });
}

/** Texto do formulário para cada campo que a validação pode recusar. */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  personId: "o cliente",
  principalCents: "o valor emprestado",
  monthlyInterestRateBps: "a taxa ao mês",
  installmentCount: "o número de parcelas",
  frequency: "a periodicidade",
  firstDueDate: "o 1º vencimento",
  lateFeeBps: "a multa",
  lateInterestMonthlyBps: "a mora",
  gracePeriodDays: "a carência",
  internalNotes: "as observações",
};

/**
 * Mensagem para o ADMIN quando `toCreateLoanRequest` lança (DEF-013): diz qual campo conferir em vez do aviso
 * genérico. Erro de formato de valor/taxa traz a regra do campo; erro desconhecido cai no aviso genérico.
 */
export function describeNewLoanError(error: unknown): string {
  if (error instanceof FormInputError) return error.message;
  if (error instanceof MoneyError) return "Valor ou taxa em formato inválido. Use números, como 5.000,00.";
  if (error instanceof ZodError) {
    const fields = [...new Set(error.issues.map((issue) => FIELD_LABELS[String(issue.path[0])]))].filter(
      (label): label is string => label !== undefined,
    );
    if (fields.length > 0) return `Confira ${fields.join(", ")}.`;
  }
  return "Confira os campos do contrato.";
}
