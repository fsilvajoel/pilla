import type { PGlite } from "@electric-sql/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migratedTestDb } from "../../db/test-db";
import { findPersonById } from "./person-repository";

describe("findPersonById", () => {
  let db: PgliteDatabase;
  let client: PGlite;

  beforeAll(async () => {
    ({ db, client } = await migratedTestDb());
  });

  afterAll(async () => {
    await client.close();
  });

  it("C5 (A4): unknown id returns null", async () => {
    const unknownId = "01970000-0000-7000-8000-000000000099";
    const person = await findPersonById(db, unknownId);
    expect(person).toBeNull();
  });
});
