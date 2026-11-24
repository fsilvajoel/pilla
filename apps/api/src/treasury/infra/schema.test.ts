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

  it("declares the expected indexes of accounts and ledger_entries", () => {
    expect(declaredIndexes(accounts)).toEqual([{ name: "accounts_pix_key_id_idx", columns: "pix_key_id" }]);
    expect(declaredIndexes(ledgerEntries)).toEqual([
      { name: "ledger_entries_account_id_entry_date_idx", columns: "account_id, entry_date" },
      { name: "ledger_entries_source_type_source_id_idx", columns: "source_type, source_id" },
    ]);
  });

  it("has every declared index in the migrated database with the same columns", async () => {
    for (const index of [...declaredIndexes(accounts), ...declaredIndexes(ledgerEntries)]) {
      const indexdef = await definition(index.name);
      expect(indexdef, index.name).toMatch(new RegExp(`USING btree \\(${index.columns}\\)$`));
    }
  });

  it("links ledger_entries.account_id to accounts.id (lazy foreign key of the drizzle schema)", async () => {
    const [foreignKey] = getTableConfig(ledgerEntries).foreignKeys;
    const reference = foreignKey?.reference();
    expect(reference?.columns.map((column) => column.name)).toEqual(["account_id"]);
    expect(reference?.foreignColumns.map((column) => column.name)).toEqual(["id"]);
    expect(reference?.foreignTable).toBe(accounts);
    const { rows } = await client.query<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'treasury.ledger_entries'::regclass and contype = 'f'",
    );
    expect(rows.map((row) => row.def)).toEqual(["FOREIGN KEY (account_id) REFERENCES treasury.accounts(id)"]);
  });
});
