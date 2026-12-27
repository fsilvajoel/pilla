// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activateLoan,
  amendLoan,
  cancelLoanContract,
  getLoanCancellation,
  getLoanAmendment,
  cancelLoan,
  updateLoan,
} from "./loans";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const draft = {
  id: ID,
  loanNumber: "2026-0001",
  personId: ID,
  type: "INSTALLMENT",
  status: "DRAFT",
  principalCents: 100000,
  monthlyInterestRateBps: 500,
  installmentCount: 3,
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2026-12-20",
  contractedAt: "2026-11-20",
  accountId: null,
  lateFeeBps: 200,
  lateInterestMonthlyBps: 100,
  gracePeriodDays: 0,
  roundingStepCents: 1,
  disbursedAt: null,
  version: 2,
};

const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();

function respond(body: unknown, status = 200): void {
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })),
  );
}

function last(): { url: string; init: RequestInit } {
  const call = fetchMock.mock.calls.at(-1);
  if (!call) throw new Error("fetch não chamado");
  return { url: call[0].toString(), init: call[1] };
}

beforeEach(() => {
  vi.stubEnv("PILLA_API_URL", "http://api.test");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("lending client", () => {
  it("C3 (A2, E10-F12): updateLoan, cancelLoan e activateLoan mandam If-Match com a versão", async () => {
    respond(draft);
    await updateLoan(ID, 2, { gracePeriodDays: 1 });
    expect(last().init.method).toBe("PATCH");
    expect(last().init.headers).toMatchObject({ "if-match": "2" });
    await cancelLoan(ID, 3);
    expect(last().url).toBe(`http://api.test/loans/${ID}/cancel`);
    expect(last().init.headers).toMatchObject({ "if-match": "3" });
    await activateLoan(ID, 4, { disbursedAt: "2026-11-20", accountId: ID });
    expect(last().init.headers).toMatchObject({ "if-match": "4" });
    expect(last().init.body).toBe(JSON.stringify({ disbursedAt: "2026-11-20", accountId: ID }));
  });
});

describe("lending client: edição de contrato ativo (ADR-0022)", () => {
  it("getLoanAmendment lê se pode editar; amendLoan manda POST /amend com If-Match", async () => {
    respond({ allowed: false, block: "HAS_PAYMENTS", detail: "Tem pagamento.", accountId: ID });
    const answer = await getLoanAmendment(ID);
    expect(answer).toMatchObject({ allowed: false, detail: "Tem pagamento." });
    expect(last().url).toBe(`http://api.test/loans/${ID}/amendment`);
    respond({ ...draft, status: "ACTIVE", accountId: ID, disbursedAt: "2026-11-20", version: 4 });
    await amendLoan(ID, 3, { principalCents: 90000 });
    expect(last().url).toBe(`http://api.test/loans/${ID}/amend`);
    expect(last().init.method).toBe("POST");
    expect(last().init.headers).toMatchObject({ "if-match": "3" });
    expect(last().init.body).toBe(JSON.stringify({ principalCents: 90000 }));
  });
});

describe("lending client: cancelamento de contrato (ADR-0025)", () => {
  it("getLoanCancellation lê a pré-visualização; cancelLoanContract manda POST /cancellation com If-Match", async () => {
    respond({
      allowed: true,
      block: null,
      detail: null,
      payments: [],
      ledgerEntries: [],
      disbursement: { accountId: ID, principalCents: 300000 },
    });
    const answer = await getLoanCancellation(ID);
    expect(answer.disbursement?.principalCents).toBe(300000);
    expect(last().url).toBe(`http://api.test/loans/${ID}/cancellation`);
    respond({ ...draft, status: "CANCELLED", accountId: ID, disbursedAt: "2026-11-20", version: 4 });
    await cancelLoanContract(ID, 3, { reason: "duplicado" });
    expect(last().url).toBe(`http://api.test/loans/${ID}/cancellation`);
    expect(last().init.method).toBe("POST");
    expect(last().init.headers).toMatchObject({ "if-match": "3" });
    expect(last().init.body).toBe(JSON.stringify({ reason: "duplicado" }));
  });
});
