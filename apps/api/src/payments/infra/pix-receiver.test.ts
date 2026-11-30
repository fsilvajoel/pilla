import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { columnsOf, indexesOf, insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato em SQL da chave Pix de recebimento do sistema (E18-F07, ADR-0020, RFC-005 §5): uma linha só.
describe("payments.pix_receiver (E18-F07)", () => {
  let client: PGlite;
  const id = testIds();
  const addReceiver = (fields: Record<string, unknown> = {}) =>
    insertRow<Record<string, unknown>>(client, "payments.pix_receiver", {
      id: id(),
      key_type: "RANDOM",
      key_value: "chave",
      receiver_name: "Recebedor",
      city: "Recife",
      updated_by: id(),
      ...fields,
    });
  beforeAll(async () => ({ client } = await migratedTestDb()));
  beforeEach(async () => {
    await client.query("delete from payments.pix_receiver");
  });
  afterAll(async () => client.close());

  it("has exactly the columns of pix_receiver, none of them pointing at a person", async () => {
    expect(await columnsOf(client, "payments", "pix_receiver")).toEqual([
      "city text not null",
      "created_at timestamp with time zone not null default now()",
      "id uuid not null",
      "key_type text not null",
      "key_value text not null",
      "receiver_name text not null",
      "singleton boolean not null default true",
      "updated_at timestamp with time zone not null default now()",
      "updated_by uuid not null",
      "version integer not null default 1",
    ]);
  });

  it("has the indexes of pix_receiver", async () => {
    expect(await indexesOf(client, "payments", "pix_receiver")).toEqual([
      "CREATE UNIQUE INDEX pix_receiver_pkey ON payments.pix_receiver USING btree (id)",
      "CREATE UNIQUE INDEX pix_receiver_singleton_key ON payments.pix_receiver USING btree (singleton)",
    ]);
  });

  it("holds a single row: a second one is refused", async () => {
    await addReceiver();
    await expect(addReceiver()).rejects.toThrow("pix_receiver_singleton_key");
  });

  it("refuses a row outside the singleton", async () => {
    await expect(addReceiver({ singleton: false })).rejects.toThrow("pix_receiver_singleton_check");
  });

  it.each(["CPF", "CNPJ", "EMAIL", "PHONE", "RANDOM"])("accepts the key type %s", async (type) => {
    expect((await addReceiver({ key_type: type })).affectedRows).toBe(1);
  });

  it("refuses an unknown key type", async () => {
    await expect(addReceiver({ key_type: "OTHER" })).rejects.toThrow("pix_receiver_key_type_check");
  });
});
