import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { findPixKeyOwner } from "./pix-key-owner";

const ANA = "01970000-0000-7000-8000-000000000001";
const CARLOS = "01970000-0000-7000-8000-000000000002";
const KEY_ANA = "01970000-0000-7000-8000-0000000000a1";
const KEY_CARLOS = "01970000-0000-7000-8000-0000000000a2";
const UNKNOWN = "01970000-0000-7000-8000-000000000099";

let handle: MigratedTestDb;

beforeAll(async () => {
  handle = await migratedTestDb();
});
afterAll(async () => handle.close());
beforeEach(async () => {
  const q = (sql: string, params: unknown[] = []) => handle.client.query(sql, params);
  await q("delete from people.pix_keys");
  await q("delete from people.addresses");
  await q("delete from people.persons");
  await q(
    `insert into people.persons (id, full_name, cpf, phone) values
     ($1, 'Ana Costa', '52998224725', '+5511987654321'),
     ($2, 'Carlos Moraes', '11144477735', '+5511987654302')`,
    [ANA, CARLOS],
  );
  // Ana tem dois endereços: só o principal conta.
  await q(
    `insert into people.addresses (id, person_id, street, number, district, city, state, postal_code, is_primary) values
     ('01970000-0000-7000-8000-0000000000b1', $1, 'Rua A', '1', 'Centro', 'Recife', 'PE', '50000000', true),
     ('01970000-0000-7000-8000-0000000000b2', $1, 'Rua B', '2', 'Centro', 'Olinda', 'PE', '53000000', false)`,
    [ANA],
  );
  await q(
    `insert into people.pix_keys (id, owner_person_id, type, value, is_primary) values
     ($1, $2, 'EMAIL', 'ana@example.com', true), ($3, $4, 'PHONE', '+5511987654302', true)`,
    [KEY_ANA, ANA, KEY_CARLOS, CARLOS],
  );
});

describe("people public: findPixKeyOwner (E18-F02)", () => {
  it("returns the key, its type, the owner name and the city of the primary address", async () => {
    expect(await findPixKeyOwner(handle.db, KEY_ANA)).toEqual({
      key: "ana@example.com",
      type: "EMAIL",
      ownerName: "Ana Costa",
      ownerCity: "Recife",
    });
  });

  it("A3: returns a null city when the owner has no address", async () => {
    expect(await findPixKeyOwner(handle.db, KEY_CARLOS)).toEqual({
      key: "+5511987654302",
      type: "PHONE",
      ownerName: "Carlos Moraes",
      ownerCity: null,
    });
  });

  it("A3: returns a null city when the owner has only a non-primary address", async () => {
    await handle.client.query("update people.addresses set is_primary = false");
    expect((await findPixKeyOwner(handle.db, KEY_ANA))?.ownerCity).toBeNull();
  });

  it("returns null for an unknown key", async () => {
    expect(await findPixKeyOwner(handle.db, UNKNOWN)).toBeNull();
  });
});
