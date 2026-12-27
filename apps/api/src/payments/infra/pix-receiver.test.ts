import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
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

  it("holds a single row: a second one is refused", async () => {
    await addReceiver();
    await expect(addReceiver()).rejects.toThrow("pix_receiver_singleton_key");
  });

  it.each(["CPF", "CNPJ", "EMAIL", "PHONE", "RANDOM"])("accepts the key type %s", async (type) => {
    expect((await addReceiver({ key_type: type })).affectedRows).toBe(1);
  });
});
