import type { PGlite } from "@electric-sql/pglite";
import { getTableConfig } from "drizzle-orm/pg-core";
import type { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migratedTestDb } from "../../db/test-db";
import { accounts, ledgerEntries } from "./schema";

interface DeclaredIndex {
  readonly name: string;
  readonly columns: string;
}

/** Índices não únicos declarados no drizzle (lê os callbacks de `treasurySchema.table`). */
function declaredIndexes(table: PgTable): DeclaredIndex[] {
  return getTableConfig(table).indexes.map((index) => ({
    name: index.config.name ?? "?",
    columns: index.config.columns.map((column) => ("name" in column ? column.name : "?")).join(", "),
  }));
}

// F02 (A11 e RFC-005 §6): o schema drizzle e a migração SQL declaram os mesmos índices (sem deriva).
describe("treasury schema.ts indexes vs migrated database (RFC-005 §6)", () => {
  let client: PGlite;
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  const definition = async (name: string): Promise<string | undefined> => {
    const { rows } = await client.query<{ indexdef: string }>(
      "select indexdef from pg_indexes where schemaname = 'treasury' and indexname = $1",
      [name],
    );
    return rows[0]?.indexdef;
  };

  it("has every declared index in the migrated database with the same columns", async () => {
    for (const index of [...declaredIndexes(accounts), ...declaredIndexes(ledgerEntries)]) {
      const indexdef = await definition(index.name);
      expect(indexdef, index.name).toMatch(new RegExp(`USING btree \\(${index.columns}\\)$`));
    }
  });
});
