import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migratedTestDb } from "../../db/test-db";

// Contrato da tabela em SQL (RFC-005 §3): o teste não depende dos nomes TypeScript do schema.ts.
type PixKey = { is_primary: boolean; version: number; created_at: Date | null; updated_at: Date | null };

describe("people.pix_keys (RFC-005 §3)", () => {
  let client: PGlite;
  let seq = 0;
  const id = () => `01970000-0000-7000-8000-${String(++seq).padStart(12, "0")}`;
  const person = async () => {
    const pid = id();
    await client.query("insert into people.persons (id, full_name, phone) values ($1, 'Ana Souza', '+5511999990000')", [
      pid,
    ]);
    return pid;
  };
  const add = (owner: string, type: string, value = `v${String(++seq)}`, isPrimary = false) =>
    client.query<PixKey>(
      "insert into people.pix_keys (id, owner_person_id, type, value, is_primary) values ($1, $2, $3, $4, $5) returning *",
      [id(), owner, type, value, isPrimary],
    );
  beforeAll(async () => ({ client } = await migratedTestDb()));
  afterAll(async () => client.close());

  it("fills is_primary, version, created_at and updated_at by default", async () => {
    const { rows } = await client.query<PixKey>(
      "insert into people.pix_keys (id, owner_person_id, type, value) values ($1, $2, 'EMAIL', 'ana@example.com') returning *",
      [id(), await person()],
    );
    expect(rows[0]).toMatchObject({ is_primary: false, version: 1 });
    expect(rows[0]?.created_at).toBeInstanceOf(Date);
    expect(rows[0]?.updated_at).toBeInstanceOf(Date);
  });

  it("refuses a type outside the list", async () => {
    await expect(add(await person(), "BANK")).rejects.toThrow(/check constraint/);
  });

  it("refuses a key of a person that does not exist", async () => {
    await expect(add("01970000-0000-7000-8000-ffffffffffff", "EMAIL")).rejects.toThrow(/foreign key constraint/);
  });

  it("accepts the same type and value twice, even for another person", async () => {
    await add(await person(), "PHONE", "+5511988887777");
    const first = await add(await person(), "PHONE", "+5511988887777");
    const second = await add(await person(), "PHONE", "+5511988887777");
    expect([first.affectedRows, second.affectedRows]).toEqual([1, 1]);
    const { rows } = await client.query(
      "select id from people.pix_keys where type = 'PHONE' and value = '+5511988887777'",
    );
    expect(rows).toHaveLength(3);
  });

  it("accepts many keys per person but only one primary", async () => {
    const pid = await person();
    await add(pid, "EMAIL", undefined, true);
    await add(pid, "RANDOM");
    await expect(add(pid, "PHONE", undefined, true)).rejects.toThrow(/unique constraint/);
  });
});
