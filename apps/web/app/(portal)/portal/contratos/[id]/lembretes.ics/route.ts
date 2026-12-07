import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getPortalLoan, PORTAL_COOKIE, PORTAL_EXPIRED_PATH, type PortalLoanDetailResponse } from "@/lib/api/portal";
import { ApiProblem } from "@/lib/api/problem";
import { buildRemindersIcs, upcomingReminders } from "@/lib/payment-reminders";
import { todayInBrt } from "@/lib/today";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** Sessão ausente ou vencida: volta à entrada do portal (E19-F03 A2), com Location relativo. */
function redirectToExpired(): NextResponse {
  return new NextResponse(null, {
    status: 307,
    headers: { location: PORTAL_EXPIRED_PATH, "cache-control": "no-store" },
  });
}

/** 404 idêntico para contrato de outra pessoa, inexistente, quitado ou sem parcela futura (RF-68, ADR-0019). */
function notFound(): NextResponse {
  return new NextResponse(null, { status: 404, headers: { "cache-control": "no-store" } });
}

/** Agenda de lembretes do contrato em .ics, só para a pessoa da sessão (RF-68, ADR-0019). */
export async function GET(_request: Request, { params }: RouteContext): Promise<NextResponse> {
  const { id } = await params;
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  if (token === undefined || token === "") return redirectToExpired();

  let loan: PortalLoanDetailResponse;
  try {
    loan = await getPortalLoan(token, id);
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 401) return redirectToExpired();
    if (error instanceof ApiProblem && error.status === 404) return notFound();
    // Falha da API vira erro, nunca um .ics vazio (E19-F03 A4).
    throw error;
  }

  const now = new Date();
  const reminders = upcomingReminders(loan, todayInBrt(now));
  if (reminders.length === 0) return notFound();

  return new NextResponse(buildRemindersIcs(reminders, now), {
    status: 200,
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="lembretes-pagamento.ics"',
      "cache-control": "private, no-store",
    },
  });
}
