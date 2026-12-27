import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §2): o teste não depende dos nomes TypeScript do schema.ts.
const entityId = "01970000-0000-7000-8000-0000000000bb";
const insert = "insert into core.audit_log (id, actor_type, actor_id, action, entity_type, entity_id, at, ip)";

describe("core.audit_log (RFC-005 §2)", () => {
  let client: PGlite;
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it("refuses an actor type outside ADMIN, CLIENT, SYSTEM", async () => {
    const bad = client.query(`${insert} values (gen_random_uuid(), 'ROBOT', null, 'x', 'loan', $1, now(), null)`, [
      entityId,
    ]);
    await expect(bad).rejects.toThrow(/check constraint/);
  });
});
