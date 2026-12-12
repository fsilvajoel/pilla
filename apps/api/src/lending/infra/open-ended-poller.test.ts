import { Logger } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "../../db/database";
import { OPEN_ENDED_POLL_INTERVAL_MS, OpenEndedInstallmentsPoller } from "./open-ended-poller";

// Caminhos que o teste HTTP (loans-open-ended) não alcança: agenda, rodada sobreposta e falhas por contrato e da leitura.
const ensure = vi.hoisted(() => ({ ensureOpenEndedInstallments: vi.fn<() => Promise<number>>() }));
vi.mock("../public/ensure-open-ended", () => ensure);

const A = "01970000-0000-7000-8000-0000000000a1";
const B = "01970000-0000-7000-8000-0000000000a2";

/** Banco falso: a leitura dos contratos devolve `ids` (ou lança `failure`); a transação só repassa. */
function fakeDb(ids: readonly string[], failure?: unknown): Database {
  const query = {
    from: () => query,
    where: () => query,
    orderBy:
      failure === undefined ? vi.fn().mockResolvedValue(ids.map((id) => ({ id }))) : vi.fn().mockRejectedValue(failure),
  };
  return {
    select: () => query,
    transaction: (run: (tx: unknown) => Promise<number>) => run("tx"),
  } as unknown as Database;
}

let errors: string[];

beforeEach(() => {
  errors = [];
  vi.spyOn(Logger, "error").mockImplementation((message: unknown) => {
    errors.push(String(message));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  ensure.ensureOpenEndedInstallments.mockReset();
});

describe("OpenEndedInstallmentsPoller", () => {
  it.each([new Error("boom"), "boom"])(
    "a failing contract is logged and the others still run (%s)",
    async (failure) => {
      ensure.ensureOpenEndedInstallments.mockRejectedValueOnce(failure).mockResolvedValueOnce(2);
      const written = await new OpenEndedInstallmentsPoller(fakeDb([A, B])).run(new Date("2026-12-14T15:00:00Z"));
      expect(written).toBe(2);
      expect(errors).toEqual([`open-ended installments failed for ${A}: boom`]);
    },
  );

  it("runs on bootstrap and every interval until destroyed", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    ensure.ensureOpenEndedInstallments.mockResolvedValue(0);
    const poller = new OpenEndedInstallmentsPoller(fakeDb([A]));
    poller.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    expect(ensure.ensureOpenEndedInstallments).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(OPEN_ENDED_POLL_INTERVAL_MS);
    expect(ensure.ensureOpenEndedInstallments).toHaveBeenCalledTimes(2);
    poller.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(OPEN_ENDED_POLL_INTERVAL_MS * 3);
    expect(ensure.ensureOpenEndedInstallments).toHaveBeenCalledTimes(2);
  });

  it("skips a tick while the previous round is still running", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let release: (value: number) => void = () => undefined;
    ensure.ensureOpenEndedInstallments.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          release = resolve;
        }),
    );
    const poller = new OpenEndedInstallmentsPoller(fakeDb([A]));
    poller.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(OPEN_ENDED_POLL_INTERVAL_MS * 2);
    expect(ensure.ensureOpenEndedInstallments).toHaveBeenCalledTimes(1);
    release(0);
    await vi.advanceTimersByTimeAsync(OPEN_ENDED_POLL_INTERVAL_MS);
    expect(ensure.ensureOpenEndedInstallments).toHaveBeenCalledTimes(2);
    poller.onModuleDestroy();
  });

  it.each([new Error("db down"), "db down"])("a failing read is logged and polling goes on (%s)", async (failure) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const poller = new OpenEndedInstallmentsPoller(fakeDb([], failure));
    poller.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(OPEN_ENDED_POLL_INTERVAL_MS);
    expect(errors).toEqual(["open-ended run failed: db down", "open-ended run failed: db down"]);
    poller.onModuleDestroy();
  });
});
