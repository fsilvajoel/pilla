import { expect, type APIRequestContext } from "@playwright/test";
import { dashboardTodayResponse, type PaymentMethod } from "@pilla/schemas";
import { z } from "zod";
import { apiBase } from "./people";

// Contratos e pagamentos de e2e criados direto pela API (sem UI), para montar muitos dados de forma rápida.

export interface E2eLoan {
  id: string;
  number: string;
  version: number;
}

export interface E2ePayment {
  id: string;
  version: number;
}

const loanCreated = z.object({ id: z.string(), loanNumber: z.string(), version: z.number() });
const paymentCreated = z.object({ id: z.string(), version: z.number(), status: z.string() });
const accountList = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean() })),
});
const terms = z.object({
  lateFeeBps: z.number(),
  lateInterestMonthlyBps: z.number(),
  gracePeriodDays: z.number(),
});

/** Hoje em Brasília (YYYY-MM-DD), somado a `days` dias de calendário. */
export function brasiliaDate(days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [year, month, day] = today.split("-").map(Number);
  const moment = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));
  return moment.toISOString().slice(0, 10);
}

export async function baseAccountId(api: APIRequestContext): Promise<string> {
  const response = await api.get(`${apiBase}/accounts`);
  expect(response.ok()).toBe(true);
  const body = accountList.parse(await response.json());
  const account = body.items.find((item) => item.active && item.name === "Conta principal");
  if (account === undefined) throw new Error("Conta principal não encontrada.");
  return account.id;
}

/** Cria um contrato de 3 parcelas mensais em DRAFT com os padrões vigentes; devolve id e número. */
export async function createDraftLoan(
  api: APIRequestContext,
  personId: string,
  firstDueDate: string,
): Promise<E2eLoan> {
  const defaults = terms.parse(await (await api.get(`${apiBase}/settings/default-terms`)).json());
  const response = await api.post(`${apiBase}/loans`, {
    data: {
      personId,
      type: "INSTALLMENT",
      principalCents: 300_000,
      monthlyInterestRateBps: 633,
      installmentCount: 3,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate,
      lateFeeBps: defaults.lateFeeBps,
      lateInterestMonthlyBps: defaults.lateInterestMonthlyBps,
      gracePeriodDays: defaults.gracePeriodDays,
    },
  });
  expect(response.status()).toBe(201);
  const body = loanCreated.parse(await response.json());
  return { id: body.id, number: body.loanNumber, version: body.version };
}

export async function activateLoan(
  api: APIRequestContext,
  loan: E2eLoan,
  accountId: string,
  disbursedAt: string,
): Promise<void> {
  const response = await api.post(`${apiBase}/loans/${loan.id}/activate`, {
    headers: { "If-Match": String(loan.version) },
    data: { disbursedAt, accountId },
  });
  expect(response.status()).toBe(200);
}

export async function registerPayment(
  api: APIRequestContext,
  fields: { loanId: string; accountId: string; amountCents: number; method: PaymentMethod; paidAt: string },
): Promise<E2ePayment> {
  const response = await api.post(`${apiBase}/payments`, { data: fields });
  expect(response.status()).toBe(201);
  const body = paymentCreated.parse(await response.json());
  expect(body.status).toBe("PENDING_REVIEW");
  return { id: body.id, version: body.version };
}

/** Rejeita o pagamento pendente (limpeza: tira o item do bloco de pendentes de /alertas). */
export async function rejectPayment(api: APIRequestContext, payment: E2ePayment): Promise<void> {
  const response = await api.post(`${apiBase}/payments/${payment.id}/reject`, {
    headers: { "If-Match": String(payment.version) },
    data: { reason: "limpeza do e2e" },
  });
  expect(response.status()).toBe(200);
}

export type DashboardToday = z.infer<typeof dashboardTodayResponse>;
export type DashboardBlock = { count: number; totalCents: number; items: readonly unknown[] };

export async function dashboardToday(api: APIRequestContext): Promise<DashboardToday> {
  const response = await api.get(`${apiBase}/dashboard/today`);
  expect(response.ok()).toBe(true);
  return dashboardTodayResponse.parse(await response.json());
}

/** "R$ 1.234,56" para centavos. */
export function moneyBr(valueCents: number): string {
  return `R$ ${(valueCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
