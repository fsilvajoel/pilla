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

  it("lista todos os administradores (RF-80)", async () => {
    const rows = await repo(test.db).list({});
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.username)).toContain("joao");
    expect(rows.map((r) => r.username)).toContain("maria");
  });

  it("não expõe senha nem hash na listagem (RN-A08)", async () => {
    const rows = await repo(test.db).list({});
    for (const row of rows) {
      expect(row).not.toHaveProperty("passwordHash");
    }
  });

  it("busca por login case-insensitive (RF-82)", async () => {
    const rows = await repo(test.db).list({ search: "JOAO" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.username).toBe("joao");
  });

  it("busca por login parcial case-insensitive (RF-82)", async () => {
    const rows = await repo(test.db).list({ search: "ria" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.username).toBe("maria");
  });

  it("filtra por ativo (RF-82)", async () => {
    const active = await repo(test.db).list({ active: true });
    expect(active).toHaveLength(1);
    expect(active[0]?.username).toBe("joao");

    const inactive = await repo(test.db).list({ active: false });
    expect(inactive).toHaveLength(1);
    expect(inactive[0]?.username).toBe("maria");
  });

  it("retorna lista vazia quando não há resultados (RF-83)", async () => {
    const rows = await repo(test.db).list({ search: "inexistente" });
    expect(rows).toHaveLength(0);
  });

  it("conta ativos excluindo um id (RN-A12)", async () => {
    const count = await repo(test.db).countActiveExcluding(ADMIN_ID);
    expect(count).toBe(0); // só joao está ativo, e ele é excluído
  });

  it("busca por id sem expor senha nem hash", async () => {
    const row = await repo(test.db).findById(ADMIN_ID);
    expect(row?.id).toBe(ADMIN_ID);
    expect(row?.username).toBe("joao");
    expect(row).not.toHaveProperty("passwordHash");
  });

  it("verifica unicidade de login case-insensitive excluindo o próprio id (RN-A07)", async () => {
    expect(await repo(test.db).usernameExistsExcluding("JOAO", null)).toBe(true);
    expect(await repo(test.db).usernameExistsExcluding("joao", ADMIN_ID)).toBe(false);
    expect(await repo(test.db).usernameExistsExcluding("pedro", null)).toBe(false);
  });

  it("insere e busca um novo administrador", async () => {
    await repo(test.db).insert({
      id: "01970000-0000-7000-8000-000000000e03",
      username: "ana",
      passwordHash: "$argon2id$teste",
      active: true,
      version: 1,
    });
    const row = await repo(test.db).findById("01970000-0000-7000-8000-000000000e03");
    expect(row?.username).toBe("ana");
    expect(row?.active).toBe(true);
  });

  it("atualiza o login com controle de versão", async () => {
    const updated = await repo(test.db).updateUsername(ADMIN_ID, "joaozinho", 1);
    expect(updated).toBe(true);
    const row = await repo(test.db).findById(ADMIN_ID);
    expect(row?.username).toBe("joaozinho");
    expect(row?.version).toBe(2);
  });

  it("não atualiza com versão conflitante", async () => {
    const updated = await repo(test.db).updateUsername(ADMIN_ID, "joaozinho", 99);
    expect(updated).toBe(false);
  });

  it("ativa e desativa com controle de versão", async () => {
    const desativado = await repo(test.db).setActive(OTHER_ID, true, 1);
    expect(desativado).toBe(true);
    const row = await repo(test.db).findById(OTHER_ID);
    expect(row?.active).toBe(true);
    expect(row?.version).toBe(2);

    const desativadoNovamente = await repo(test.db).setActive(OTHER_ID, false, 2);
    expect(desativadoNovamente).toBe(true);
    const row2 = await repo(test.db).findById(OTHER_ID);
    expect(row2?.active).toBe(false);
    expect(row2?.version).toBe(3);
  });

  it("não desativa com versão conflitante", async () => {
    const updated = await repo(test.db).setActive(OTHER_ID, false, 99);
    expect(updated).toBe(false);
  });
});
