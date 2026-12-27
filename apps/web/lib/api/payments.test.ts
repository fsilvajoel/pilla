// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("./client", () => client);

import { confirmPayment, createPayment, rejectPayment, reversePayment } from "./payments";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";

function lastOptions(): Record<string, unknown> {
  const call = client.apiFetch.mock.calls.at(-1) as [Record<string, unknown>] | undefined;
  if (!call) throw new Error("apiFetch não chamado");
  return call[0];
}

beforeEach(() => {
  client.apiFetch.mockReset();
  client.apiFetch.mockResolvedValue({ ok: true });
});

describe("payments client", () => {
  it("createPayment manda a Idempotency-Key", async () => {
    const body = { loanId: ID };
    expect(await createPayment(body as never, "chave-1")).toEqual({ ok: true });
    expect(lastOptions()).toMatchObject({
      method: "POST",
      path: "/payments",
      body,
      headers: { "idempotency-key": "chave-1" },
    });
  });

  it("confirm, reject e reverse levam a versão em If-Match", async () => {
    await confirmPayment(ID, 3);
    expect(lastOptions()).toMatchObject({
      method: "POST",
      path: `/payments/${ID}/confirm`,
      body: {},
      headers: { "if-match": "3" },
    });
    await rejectPayment(ID, 4, { reason: "Valor errado" });
    expect(lastOptions()).toMatchObject({
      path: `/payments/${ID}/reject`,
      body: { reason: "Valor errado" },
      headers: { "if-match": "4" },
    });
    await reversePayment(ID, 5, { reason: "Duplicado" });
    expect(lastOptions()).toMatchObject({
      path: `/payments/${ID}/reverse`,
      body: { reason: "Duplicado" },
      headers: { "if-match": "5" },
    });
  });
});
