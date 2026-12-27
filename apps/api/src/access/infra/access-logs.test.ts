import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §7): tentativa de entrada no portal, só acrescenta.
describe("access.access_logs (RFC-005 §7)", () => {
  let client: PGlite;
  const id = testIds();
  const add = (fields: Record<string, unknown> = {}) =>
    insertRow<{ at: Date | null; ip: string; result: string }>(client, "access.access_logs", {
      id: id(),
      ip: "203.0.113.7",
      cpf_hash: "a".repeat(64),
      result: "OK",
      ...fields,
    });
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it("refuses an unknown result", async () => {
    await expect(add({ result: "ERROR" })).rejects.toThrow(/check constraint/);
  });
});
