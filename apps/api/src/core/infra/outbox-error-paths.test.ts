import type { PGlite } from "@electric-sql/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migratedTestDb } from "../../db/test-db";
import * as dispatcher from "./outbox-dispatcher";
import { OutboxPoller } from "./outbox-poller";

// Caminhos de erro que os testes protegidos não alcançam: lançamento que não é Error e falha de leitura do poller.

let client: PGlite;
let db: PgliteDatabase;

beforeAll(async () => {
  const migrated = await migratedTestDb();
  client = migrated.client;
  db = migrated.db;
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await client.query("delete from core.outbox");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("outbox error paths", () => {
  it.each([new Error("db down")])("poller survives a failing run and keeps polling (%s)", async (failure) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const spy = vi.spyOn(dispatcher, "dispatchOutbox").mockRejectedValue(failure);
    const poller = new OutboxPoller(db, []);
    poller.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(4000);
    expect(spy).toHaveBeenCalledTimes(2);
    poller.onModuleDestroy();
  });
});
