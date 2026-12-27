import type { PGlite } from "@electric-sql/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb } from "../../db/test-db";
import { listPersons } from "./person-list";

describe("listPersons (C7-C17, C19)", () => {
  let client: PGlite;
  let db: PgliteDatabase;

  beforeAll(async () => {
    ({ client, db } = await migratedTestDb());
  });

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    await client.query("delete from people.persons");
  });

  const insertPerson = async (id: string, fullName: string, cpf: string | null, phone: string, active: boolean) => {
    await client.query(`insert into people.persons (id, full_name, cpf, phone, active) values ($1, $2, $3, $4, $5)`, [
      id,
      fullName,
      cpf,
      phone,
      active,
    ]);
  };

  it("C12 (A11): search CPF '529.982.247-25' returns exactly Ana CPF with null nextCursor; partial prefix '529982' gives only Ana CPF; middle digits '982247' gives empty", async () => {
    await insertPerson("01970000-0000-7000-8000-000000000207", "Ana CPF", "52998224725", "+5511987654207", true);
    await insertPerson("01970000-0000-7000-8000-000000000208", "Bia CPF", "11144477735", "+5511987654208", true);

    const result = await listPersons(db, { search: "529.982.247-25", limit: 20, cursor: null, active: null });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual({
      id: "01970000-0000-7000-8000-000000000207",
      fullName: "Ana CPF",
      cpf: "52998224725",
      phone: "+5511987654207",
      active: true,
    });
    expect(result.nextCursor).toBeNull();

    // Partial prefix "529982" gives only Ana CPF 0207 (not Bia CPF)
    const resultPartial = await listPersons(db, { search: "529982", limit: 20, cursor: null, active: null });

    expect(resultPartial.items).toHaveLength(1);
    expect(resultPartial.items[0]).toEqual({
      id: "01970000-0000-7000-8000-000000000207",
      fullName: "Ana CPF",
      cpf: "52998224725",
      phone: "+5511987654207",
      active: true,
    });
    expect(resultPartial.nextCursor).toBeNull();

    // Middle digits "982247" gives empty
    const resultMiddle = await listPersons(db, { search: "982247", limit: 20, cursor: null, active: null });

    expect(resultMiddle).toEqual({ items: [], nextCursor: null });
  });

  it("C13 (A12): returns four people in lower(full_name), id order with null nextCursor", async () => {
    // Insert in physical order: 0211, 0210, 0209, 0212
    await insertPerson("01970000-0000-7000-8000-000000000211", "Ana Souza", "39053344705", "+5511987654211", true);
    await insertPerson("01970000-0000-7000-8000-000000000210", "Ana Souza", "11144477735", "+5511987654210", true);
    await insertPerson("01970000-0000-7000-8000-000000000209", "Bruno Lima", "52998224725", "+5511987654209", true);
    await insertPerson("01970000-0000-7000-8000-000000000212", "ana lima", null, "+5511987654212", true);

    const result = await listPersons(db, { search: "", limit: 20, cursor: null, active: null });

    expect(result.items).toHaveLength(4);
    // Order by lower(full_name), then id:
    // "ana lima" (0212) < "ana souza" (0210) < "ana souza" (0211) < "bruno lima" (0209)
    expect(result.items[0]).toEqual({
      id: "01970000-0000-7000-8000-000000000212",
      fullName: "ana lima",
      cpf: null,
      phone: "+5511987654212",
      active: true,
    });
    expect(result.items[1]).toEqual({
      id: "01970000-0000-7000-8000-000000000210",
      fullName: "Ana Souza",
      cpf: "11144477735",
      phone: "+5511987654210",
      active: true,
    });
    expect(result.items[2]).toEqual({
      id: "01970000-0000-7000-8000-000000000211",
      fullName: "Ana Souza",
      cpf: "39053344705",
      phone: "+5511987654211",
      active: true,
    });
    expect(result.items[3]).toEqual({
      id: "01970000-0000-7000-8000-000000000209",
      fullName: "Bruno Lima",
      cpf: "52998224725",
      phone: "+5511987654209",
      active: true,
    });
    expect(result.nextCursor).toBeNull();
  });

  it("C15 (A14): active null and true return only active person; active false returns only inactive person", async () => {
    await insertPerson("01970000-0000-7000-8000-000000000215", "Ativa Silva", "52998224725", "+5511987654215", true);
    await insertPerson("01970000-0000-7000-8000-000000000216", "Inativa Souza", "39053344705", "+5511987654216", false);

    const resultNull = await listPersons(db, { search: "", limit: 20, cursor: null, active: null });
    const resultTrue = await listPersons(db, { search: "", limit: 20, cursor: null, active: true });
    const resultFalse = await listPersons(db, { search: "", limit: 20, cursor: null, active: false });

    expect(resultNull.items).toHaveLength(1);
    expect(resultNull.items[0]).toEqual({
      id: "01970000-0000-7000-8000-000000000215",
      fullName: "Ativa Silva",
      cpf: "52998224725",
      phone: "+5511987654215",
      active: true,
    });
    expect(resultNull.nextCursor).toBeNull();

    expect(resultTrue.items).toHaveLength(1);
    expect(resultTrue.items[0]).toEqual({
      id: "01970000-0000-7000-8000-000000000215",
      fullName: "Ativa Silva",
      cpf: "52998224725",
      phone: "+5511987654215",
      active: true,
    });
    expect(resultTrue.nextCursor).toBeNull();

    expect(resultFalse.items).toHaveLength(1);
    expect(resultFalse.items[0]).toEqual({
      id: "01970000-0000-7000-8000-000000000216",
      fullName: "Inativa Souza",
      cpf: "39053344705",
      phone: "+5511987654216",
      active: false,
    });
    expect(resultFalse.nextCursor).toBeNull();
  });

  it("C19 (A17): each malformed cursor rejects with exact message 'invalid cursor'", async () => {
    const malformedCursors = [
      "abc",
      "bm90IGpzb24=", // base64 of "not json"
      "eyJmdWxsTmFtZSI6ImFuYSJ9", // base64 of {"fullName":"ana"} (no id)
      "eyJmdWxsTmFtZSI6MSwiaWQiOiJ4In0=", // base64 of {"fullName":1,"id":"x"} (fullName not string)
    ];

    for (const cursor of malformedCursors) {
      await expect(listPersons(db, { search: "", limit: 20, cursor, active: null })).rejects.toThrow("invalid cursor");
    }
  });
});
