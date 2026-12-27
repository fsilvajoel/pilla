import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { adminUsers } from "./schema";
import { adminUserRepository } from "./admin-user-repository";

const ADMIN_ID = "01970000-0000-7000-8000-000000000e01";
const OTHER_ID = "01970000-0000-7000-8000-000000000e02";

describe("access.adminUserRepository (RF-80 a RF-83, RN-A07, RN-A12)", () => {
  let test: MigratedTestDb;
  const repo = (db: MigratedTestDb["db"]) => adminUserRepository(db);

  beforeAll(async () => {
    test = await migratedTestDb();
  });
  afterAll(async () => test.close());

  beforeEach(async () => {
    await test.db.delete(adminUsers);
    await test.db.insert(adminUsers).values([
      { id: ADMIN_ID, username: "joao", passwordHash: "$argon2id$teste", active: true, version: 1 },
      { id: OTHER_ID, username: "maria", passwordHash: "$argon2id$teste", active: false, version: 1 },
    ]);
  });

  it("busca por login parcial case-insensitive (RF-82)", async () => {
    const rows = await repo(test.db).list({ search: "ria" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.username).toBe("maria");
  });

  it("conta ativos excluindo um id (RN-A12)", async () => {
    const count = await repo(test.db).countActiveExcluding(ADMIN_ID);
    expect(count).toBe(0); // só joao está ativo, e ele é excluído
  });

  it("verifica unicidade de login case-insensitive excluindo o próprio id (RN-A07)", async () => {
    expect(await repo(test.db).usernameExistsExcluding("JOAO", null)).toBe(true);
    expect(await repo(test.db).usernameExistsExcluding("joao", ADMIN_ID)).toBe(false);
    expect(await repo(test.db).usernameExistsExcluding("pedro", null)).toBe(false);
  });
});
