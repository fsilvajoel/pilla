import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §7, ADR-0011): administrador com usuário único.
describe("access.admin_users (RFC-005 §7)", () => {
  let client: PGlite;
  const id = testIds();
  const add = (fields: Record<string, unknown> = {}) =>
    insertRow<{ active: boolean; version: number; last_login_at: Date | null; created_at: Date | null }>(
      client,
      "access.admin_users",
      { id: id(), username: `admin-${id()}`, password_hash: "$argon2id$teste", ...fields },
    );
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it("refuses a repeated username", async () => {
    await add({ username: "joel" });
    await expect(add({ username: "joel" })).rejects.toThrow(/unique constraint/);
  });
});
