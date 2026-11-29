import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { findAccountPixKey } from "./account-pix-key";

const WITH_KEY = "01970000-0000-7000-8000-000000000001";
const INACTIVE = "01970000-0000-7000-8000-000000000002";
const NO_KEY = "01970000-0000-7000-8000-000000000003";
const KEY_ID = "01970000-0000-7000-8000-0000000000f1";
const UNKNOWN = "01970000-0000-7000-8000-000000000099";

let handle: MigratedTestDb;

beforeAll(async () => {
  handle = await migratedTestDb();
});
afterAll(async () => handle.close());
beforeEach(async () => {
  await handle.client.query("delete from treasury.accounts");
  await handle.client.query(
    `insert into treasury.accounts (id, name, active, pix_key_id) values
       ($1, 'Com chave', true, $4), ($2, 'Inativa', false, $4), ($3, 'Sem chave', true, null)`,
    [WITH_KEY, INACTIVE, NO_KEY, KEY_ID],
  );
});

describe("treasury public: findAccountPixKey (E18-F02)", () => {
  it("returns active and the linked key id", async () => {
    expect(await findAccountPixKey(handle.db, WITH_KEY)).toEqual({ active: true, pixKeyId: KEY_ID });
  });

  it("returns a null key id for an account without a linked key", async () => {
    expect(await findAccountPixKey(handle.db, NO_KEY)).toEqual({ active: true, pixKeyId: null });
  });

  it("returns inactive for an inactive account", async () => {
    expect(await findAccountPixKey(handle.db, INACTIVE)).toEqual({ active: false, pixKeyId: KEY_ID });
  });

  it("returns null for an unknown account", async () => {
    expect(await findAccountPixKey(handle.db, UNKNOWN)).toBeNull();
  });
});
