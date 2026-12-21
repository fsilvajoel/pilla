import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { findPersonIdsByName, findPersonNames, personExists } from "./person-lookup";

const ANA_ID = "01970000-0000-7000-8000-000000000001";
const CARLOS_ID = "01970000-0000-7000-8000-000000000002";
const UNKNOWN_ID = "01970000-0000-7000-8000-000000000099";

let handle: MigratedTestDb;
let client: PGlite;

beforeAll(async () => {
  handle = await migratedTestDb();
  client = handle.client;
});
afterAll(async () => handle.close());
beforeEach(async () => {
  await client.query("delete from people.persons");
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone) values
     ($1, 'Ana Costa', '52998224725', '+5511987654321'),
     ($2, 'Carlos Moraes', '11144477735', '+5511987654302')`,
    [ANA_ID, CARLOS_ID],
  );
});

describe("people public: findPersonNames", () => {
  it("C1: returns the name of each existing id", async () => {
    const names = await findPersonNames(handle.db, [ANA_ID, CARLOS_ID]);
    expect(names.get(ANA_ID)).toBe("Ana Costa");
    expect(names.get(CARLOS_ID)).toBe("Carlos Moraes");
    expect(names.size).toBe(2);
  });

  it("C2: omits an unknown id", async () => {
    const names = await findPersonNames(handle.db, [ANA_ID, UNKNOWN_ID]);
    expect([...names.keys()]).toEqual([ANA_ID]);
    expect(names.has(UNKNOWN_ID)).toBe(false);
  });

  it("C1: returns an empty map for no ids", async () => {
    expect((await findPersonNames(handle.db, [])).size).toBe(0);
  });
});

describe("people public: personExists", () => {
  it("C2: personExists is true for an existing person and false for an unknown one", async () => {
    expect(await personExists(handle.db, ANA_ID)).toBe(true);
    expect(await personExists(handle.db, UNKNOWN_ID)).toBe(false);
  });
});

describe("people public: findPersonIdsByName", () => {
  const seed = async (ids: readonly { id: string; fullName: string }[]) => {
    for (const { id, fullName } of ids) {
      await client.query(
        `insert into people.persons (id, full_name, cpf, phone) values ($1, $2, null, '+5511000000000')`,
        [id, fullName],
      );
    }
  };

  it("C22 (A15): encontra pelo nome sem acento e sem maiuscula", async () => {
    await seed([
      { id: "01970000-0000-7000-8000-000000000701", fullName: "José Conceição" },
      { id: "01970000-0000-7000-8000-000000000702", fullName: "Maria da Silva" },
    ]);
    const ids = await findPersonIdsByName(handle.db, "jose");
    expect(ids).toEqual(["01970000-0000-7000-8000-000000000701"]);
    const idsUpper = await findPersonIdsByName(handle.db, "CONCEICAO");
    expect(idsUpper).toEqual(["01970000-0000-7000-8000-000000000701"]);
    const idsPartial = await findPersonIdsByName(handle.db, "da silva");
    expect(idsPartial).toEqual(["01970000-0000-7000-8000-000000000702"]);
  });

  it("C23 (A15): trata % e _ como literais, nao curingas do like", async () => {
    await seed([
      { id: "01970000-0000-7000-8000-000000000711", fullName: "100% Puro" },
      { id: "01970000-0000-7000-8000-000000000712", fullName: "A_B Cursos" },
      { id: "01970000-0000-7000-8000-000000000713", fullName: "AXB Cursos" },
    ]);
    expect(await findPersonIdsByName(handle.db, "100%")).toEqual(["01970000-0000-7000-8000-000000000711"]);
    expect(await findPersonIdsByName(handle.db, "100 %")).toEqual([]);
    expect(await findPersonIdsByName(handle.db, "A_B")).toEqual(["01970000-0000-7000-8000-000000000712"]);
    expect(await findPersonIdsByName(handle.db, "AXB")).toEqual(["01970000-0000-7000-8000-000000000713"]);
  });

  it("returns no ids when the search term is blank (RF-220)", async () => {
    await seed([{ id: "01970000-0000-7000-8000-000000000722", fullName: "Ana Costa" }]);
    expect(await findPersonIdsByName(handle.db, "   ")).toEqual([]);
  });

  it("C24 (A15): nome sem resultado devolve lista vazia", async () => {
    await seed([{ id: "01970000-0000-7000-8000-000000000721", fullName: "Ana Costa" }]);
    expect(await findPersonIdsByName(handle.db, "Ninguem")).toEqual([]);
  });

  it("C25 (A15): nao tem limite de quantidade de ids devolvidos", async () => {
    const rows: { id: string; fullName: string }[] = [];
    for (let n = 0; n < 50; n++) {
      rows.push({ id: `01970000-0000-7000-8000-000000000${String(800 + n)}`, fullName: "Nome Comum Xpto" });
    }
    await seed(rows);
    const ids = await findPersonIdsByName(handle.db, "nome comum");
    expect(ids).toHaveLength(50);
    expect(ids).toEqual(rows.map((row) => row.id));
  });
});
