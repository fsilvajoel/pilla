import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import * as accountRepository from "../infra/account-repository";
import { setAccountPixKey } from "./set-account-pix-key";

// RF-67: defesa que a rota não alcança (conta apagada entre a gravação e a releitura; conta nunca é apagada).
const ACCOUNT = "01970000-0000-7000-8000-000000000003";
const ADMIN = "01970000-0000-7000-8000-000000000009";
let handle: MigratedTestDb;

beforeAll(async () => {
  handle = await migratedTestDb();
});
afterAll(async () => handle.close());

describe("setAccountPixKey", () => {
  it("finds no summary of an unknown account", async () => {
    expect(await accountRepository.findAccountSummary(handle.db, ACCOUNT)).toBeNull();
  });

  it("fails when the account vanishes before the reread", async () => {
    await handle.client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta', true)", [ACCOUNT]);
    const spy = vi.spyOn(accountRepository, "findAccountSummary").mockResolvedValue(null);
    const current = await handle.db.transaction((tx) => accountRepository.lockAccountPixKey(tx, ACCOUNT));
    await expect(
      setAccountPixKey(handle.db, ACCOUNT, { pixKeyId: null }, current?.version ?? null, new Date(), {
        type: "ADMIN",
        adminUserId: ADMIN,
        ip: null,
      }),
    ).rejects.toThrow("account vanished after the pix key update");
    spy.mockRestore();
  });
});
