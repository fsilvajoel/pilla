"use server";

import type { PixChargeOption, PixChargeResponse, PixNoticeResponse } from "@pilla/schemas";
import { pixChargeOptionSchema } from "@pilla/schemas";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createPortalPixCharge,
  getPortalLoans,
  notifyPortalPixCharge,
  PORTAL_COOKIE,
  PORTAL_EXPIRED_PATH,
} from "@/lib/api/portal";
import { ApiProblem } from "@/lib/api/problem";
import { isPixBlocked } from "@/lib/portal-overdue";
import { portalPixBlocked, toPortalPixError, type PortalPixActionResult } from "@/lib/portal-pix";
import { todayInBrt } from "@/lib/today";

async function token(): Promise<string | undefined> {
  return (await cookies()).get(PORTAL_COOKIE)?.value;
}

function handle(error: unknown): ReturnType<typeof toPortalPixError> {
  // Sessão vencida: mesma saída do resto do portal.
  if (error instanceof ApiProblem && error.status === 401) redirect(PORTAL_EXPIRED_PATH);
  return toPortalPixError(error);
}

/** Gera a cobrança Pix (E18 D1). Só a opção vem do navegador; o valor e o bloqueio por atraso são do servidor. */
export async function createPixChargeAction(
  loanId: string,
  option: PixChargeOption,
  amountCents?: number,
): Promise<PortalPixActionResult<PixChargeResponse>> {
  try {
    const parsed = pixChargeOptionSchema.parse(option);
    const session = await token();
    const { items } = await getPortalLoans(session);
    if (isPixBlocked(items, todayInBrt(new Date()))) return portalPixBlocked();
    return { ok: true, data: await createPortalPixCharge(session, loanId, parsed, amountCents) };
  } catch (error) {
    return handle(error);
  }
}

/** "Já paguei" (E18 D6): cria o aviso em conferência; não altera saldo. */
export async function notifyPixChargeAction(chargeId: string): Promise<PortalPixActionResult<PixNoticeResponse>> {
  try {
    return { ok: true, data: await notifyPortalPixCharge(await token(), chargeId) };
  } catch (error) {
    return handle(error);
  }
}
