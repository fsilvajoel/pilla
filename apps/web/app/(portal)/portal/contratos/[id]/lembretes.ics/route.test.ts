import { isoDate } from "@pilla/finance";
import type { PortalLoanDetailResponse } from "@pilla/schemas";
import { cookies } from "next/headers";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { getPortalLoan } from "@/lib/api/portal";
import { ApiProblem } from "@/lib/api/problem";
import { buildRemindersIcs, type PaymentReminder, upcomingReminders } from "@/lib/payment-reminders";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/api/portal", () => ({
  PORTAL_COOKIE: "pilla_portal",
  PORTAL_EXPIRED_PATH: "/portal/sessao-vencida",
  getPortalLoan: vi.fn(),
}));
vi.mock("@/lib/payment-reminders", () => ({
  upcomingReminders: vi.fn(),
  buildRemindersIcs: vi.fn(),
}));

import { GET } from "./route";

type CookieStore = Awaited<ReturnType<typeof cookies>>;

/** Cookie da sessão (ou nenhum): só o `get` que a rota usa. */
function cookieStore(value: string | undefined): CookieStore {
  return {
    get: (name: string) => (value === undefined || name !== "pilla_portal" ? undefined : { name, value }),
  } as unknown as CookieStore;
}

const LOAN_ID = "7f3c2a10-0000-4000-8000-000000000001";
const TOKEN = "token-da-sessao";
// Dummy: a rota só repassa o contrato à função mockada.
const LOAN = {} as PortalLoanDetailResponse;
const REMINDERS: PaymentReminder[] = [
  { uid: "loan-1-parcela-2@pilla", number: 2, total: 3, dueDate: isoDate("2026-12-05") },
];
const ICS = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n";

function context(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

const request = new Request("http://interno/portal/contratos/x/lembretes.ics");

describe("GET /portal/contratos/[id]/lembretes.ics (E19-F03, RF-68, ADR-0019)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // 02:30 UTC de 18/11 é 23h30 de 17/11 em Brasília.
    vi.setSystemTime(new Date("2026-11-18T02:30:00Z"));
    vi.mocked(cookies).mockResolvedValue(cookieStore(TOKEN));
    vi.mocked(getPortalLoan).mockResolvedValue(LOAN);
    vi.mocked(upcomingReminders).mockReturnValue(REMINDERS);
    vi.mocked(buildRemindersIcs).mockReturnValue(ICS);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("devolve 200 com o .ics, tipo text/calendar, inline, nome sem dado pessoal e no-store", async () => {
    const res = await GET(request, context(LOAN_ID));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="lembretes-pagamento.ics"');
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.text()).toBe(ICS);
  });

  it("passa o id e o token da sessão a getPortalLoan, e o dia de Brasília e o instante a lembretes e ao .ics", async () => {
    await GET(request, context(LOAN_ID));
    expect(getPortalLoan).toHaveBeenCalledWith(TOKEN, LOAN_ID);
    expect(upcomingReminders).toHaveBeenCalledWith(LOAN, "2026-11-17");
    expect(buildRemindersIcs).toHaveBeenCalledWith(REMINDERS, new Date("2026-11-18T02:30:00Z"));
  });

  it("sem cookie: 307 para a sessão vencida, com Location relativo e sem chamar a API", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieStore(undefined));
    const res = await GET(request, context(LOAN_ID));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/portal/sessao-vencida");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(getPortalLoan).not.toHaveBeenCalled();
  });

  it("cookie vazio conta como sem sessão", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieStore(""));
    const res = await GET(request, context(LOAN_ID));
    expect(res.status).toBe(307);
    expect(getPortalLoan).not.toHaveBeenCalled();
  });

  it("401 da API: 307 para a sessão vencida, com Location relativo", async () => {
    vi.mocked(getPortalLoan).mockRejectedValue(new ApiProblem(401, null));
    const res = await GET(request, context(LOAN_ID));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/portal/sessao-vencida");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("404 da API: 404 no-store", async () => {
    vi.mocked(getPortalLoan).mockRejectedValue(new ApiProblem(404, null));
    const res = await GET(request, context(LOAN_ID));
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toBeNull();
  });

  it("sem parcela futura: o mesmo 404 (corpo e cabeçalhos idênticos ao da API)", async () => {
    vi.mocked(getPortalLoan).mockRejectedValue(new ApiProblem(404, null));
    const notFoundFromApi = await GET(request, context(LOAN_ID));

    vi.mocked(getPortalLoan).mockResolvedValue(LOAN);
    vi.mocked(upcomingReminders).mockReturnValue([]);
    const noFuture = await GET(request, context(LOAN_ID));

    expect(noFuture.status).toBe(404);
    expect(noFuture.status).toBe(notFoundFromApi.status);
    expect(await noFuture.text()).toBe(await notFoundFromApi.text());
    expect([...noFuture.headers.entries()]).toEqual([...notFoundFromApi.headers.entries()]);
    expect(buildRemindersIcs).not.toHaveBeenCalled();
  });

  it("falha da API que não é 401 nem 404: propaga o erro, nunca um .ics vazio", async () => {
    const boom = new ApiProblem(500, null);
    vi.mocked(getPortalLoan).mockRejectedValue(boom);
    await expect(GET(request, context(LOAN_ID))).rejects.toBe(boom);
    expect(buildRemindersIcs).not.toHaveBeenCalled();
  });

  it("erro de rede também é propagado", async () => {
    const network = new TypeError("fetch failed");
    vi.mocked(getPortalLoan).mockRejectedValue(network);
    await expect(GET(request, context(LOAN_ID))).rejects.toBe(network);
  });
});
