import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §7): uma linha por pessoa; habilitado sempre diz quando e por quem.
describe("access.portal_access (RFC-005 §7)", () => {
  let client: PGlite;
  const id = testIds();
  let adminUserId = "";
  const add = (fields: Record<string, unknown> = {}) =>
    insertRow<{ enabled: boolean; version: number; created_at: Date | null }>(client, "access.portal_access", {
      person_id: id(),
      enabled: true,
      enabled_at: "2026-11-16T12:00:00Z",
      enabled_by: adminUserId,
      ...fields,
    });
  beforeAll(async () => {
    ({ client } = await migratedTestDb());
    adminUserId = id();
    await insertRow(client, "access.admin_users", {
      id: adminUserId,
      username: "admin",
      password_hash: "$argon2id$teste",
    });
  });
  afterAll(async () => client.close());

  it("stores a disabled access without enabled_at and enabled_by", async () => {
    const { rows } = await add({ enabled: false, enabled_at: null, enabled_by: null });
    expect(rows[0]?.enabled).toBe(false);
  });

  it.each(["enabled_at", "enabled_by"])("refuses an enabled access without %s", async (field) => {
    await expect(add({ [field]: null })).rejects.toThrow(/check constraint/);
  });

  it("refuses a second row for the same person", async () => {
    const personId = id();
    await add({ person_id: personId });
    await expect(add({ person_id: personId })).rejects.toThrow(/duplicate key/);
  });

  it("refuses an admin user that does not exist", async () => {
    await expect(add({ enabled_by: "01970000-0000-7000-8000-ffffffffffff" })).rejects.toThrow(/foreign key constraint/);
  });
});
