import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { adminUsers, sessions } from "../infra/schema";
import { adminUsersService } from "./admin-users.service";
import { verifyPassword } from "../domain/password";

const ACTOR = { adminUserId: "01970000-0000-7000-8000-000000000e01", ip: "203.0.113.7" };
const ADMIN_ID = "01970000-0000-7000-8000-000000000e01";
const SECOND_ID = "01970000-0000-7000-8000-000000000e02";

describe("access.adminUsersService (RF-85 a RF-92, RN-A06 a RN-A14)", () => {
  let test: MigratedTestDb;
  const service = (db: MigratedTestDb["db"]) => adminUsersService(db);

  beforeAll(async () => {
    test = await migratedTestDb();
  });
  afterAll(async () => test.close());

  beforeEach(async () => {
    await test.db.delete(adminUsers);
    await test.db.insert(adminUsers).values([
      { id: ADMIN_ID, username: "joao", passwordHash: "$argon2id$teste", active: true, version: 1 },
      { id: SECOND_ID, username: "maria", passwordHash: "$argon2id$teste", active: true, version: 1 },
    ]);
  });

  describe("create (RF-85, RN-A06, RN-A07, RN-A08, RN-A09, RN-A13)", () => {
    it("cria um administrador ativo com hash argon2id", async () => {
      const result = await service(test.db).create({ username: "ana", password: "senha123" }, ACTOR);
      expect(result.active).toBe(true);
      expect(result.username).toBe("ana");
      expect(result.version).toBe(1);
      expect(result.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

      const [row] = await test.db.select().from(adminUsers).where(eq(adminUsers.id, result.id));
      expect(await verifyPassword(row?.passwordHash ?? "", "senha123")).toBe(true);
      expect(await verifyPassword(row?.passwordHash ?? "", "outra")).toBe(false);
    });

    it("trim do login antes de gravar (RN-A07)", async () => {
      const result = await service(test.db).create({ username: "  ana  ", password: "senha123" }, ACTOR);
      expect(result.username).toBe("ana");
    });

    it("recusa login duplicado com diferença de caixa (RN-A07)", async () => {
      await expect(service(test.db).create({ username: "JOAO", password: "senha123" }, ACTOR)).rejects.toMatchObject({
        code: "DUPLICATE_USERNAME",
      });
    });

    it("recusa login duplicado com espaços externos (RN-A07)", async () => {
      await expect(
        service(test.db).create({ username: "  joao  ", password: "senha123" }, ACTOR),
      ).rejects.toMatchObject({
        code: "DUPLICATE_USERNAME",
      });
    });

    it("não expõe senha nem hash no resultado (RN-A08)", async () => {
      const result = await service(test.db).create({ username: "ana", password: "senha123" }, ACTOR);
      expect(result).not.toHaveProperty("password");
      expect(result).not.toHaveProperty("passwordHash");
    });
  });

  describe("updateUsername (RF-86, RN-A07, RN-A13)", () => {
    it("altera o login de um administrador", async () => {
      const result = await service(test.db).updateUsername(ADMIN_ID, { username: "joaozinho", version: 1 }, ACTOR);
      expect(result.username).toBe("joaozinho");
      expect(result.version).toBe(2);
    });

    it("recusa login já ocupado por outra conta (RN-A07)", async () => {
      await expect(
        service(test.db).updateUsername(ADMIN_ID, { username: "maria", version: 1 }, ACTOR),
      ).rejects.toMatchObject({ code: "DUPLICATE_USERNAME" });
    });

    it("não altera a conta quando o login está em conflito (RF-86)", async () => {
      await expect(
        service(test.db).updateUsername(ADMIN_ID, { username: "maria", version: 1 }, ACTOR),
      ).rejects.toThrow();
      const row = await test.db.select().from(adminUsers).where(eq(adminUsers.id, ADMIN_ID));
      expect(row[0]?.username).toBe("joao");
    });

    it("recusa administrador não encontrado (ADMIN_NOT_FOUND)", async () => {
      await expect(
        service(test.db).updateUsername("00000000-0000-0000-0000-000000000000", { username: "x", version: 1 }, ACTOR),
      ).rejects.toMatchObject({ code: "ADMIN_NOT_FOUND" });
    });

    it("recusa versão conflitante (VERSION_CONFLICT)", async () => {
      await expect(
        service(test.db).updateUsername(ADMIN_ID, { username: "joaozinho", version: 99 }, ACTOR),
      ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    });
  });

  describe("resetPassword (RF-88, RN-A08, RN-A10, RN-A13)", () => {
    it("redefine a senha de outro administrador", async () => {
      const result = await service(test.db).resetPassword(SECOND_ID, { password: "novaSenha456", version: 1 }, ACTOR);
      expect(result.id).toBe(SECOND_ID);

      const [row] = await test.db.select().from(adminUsers).where(eq(adminUsers.id, SECOND_ID));
      expect(await verifyPassword(row?.passwordHash ?? "", "novaSenha456")).toBe(true);
      expect(await verifyPassword(row?.passwordHash ?? "", "$argon2id$teste")).toBe(false);
    });

    it("duas redefinições simultâneas com a mesma versão: só uma vale (RN-A13)", async () => {
      const results = await Promise.allSettled(
        ["primeira123", "segunda456"].map((password) =>
          service(test.db).resetPassword(SECOND_ID, { password, version: 1 }, ACTOR),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "VERSION_CONFLICT" } });
    });

    it("não expõe a senha antiga nem a nova no resultado (RN-A08)", async () => {
      const result = await service(test.db).resetPassword(SECOND_ID, { password: "novaSenha456", version: 1 }, ACTOR);
      expect(result).toEqual({ id: SECOND_ID });
    });

    it("recusa administrador não encontrado", async () => {
      await expect(
        service(test.db).resetPassword(
          "00000000-0000-0000-0000-000000000000",
          { password: "senha123", version: 1 },
          ACTOR,
        ),
      ).rejects.toMatchObject({ code: "ADMIN_NOT_FOUND" });
    });

    it("recusa versão conflitante", async () => {
      await expect(
        service(test.db).resetPassword(SECOND_ID, { password: "senha123", version: 99 }, ACTOR),
      ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    });
  });

  describe("activate (RF-89, RN-A13)", () => {
    it("reativa um administrador desativado", async () => {
      await test.db.update(adminUsers).set({ active: false }).where(eq(adminUsers.id, SECOND_ID));
      const result = await service(test.db).activate(SECOND_ID, 1, ACTOR);
      expect(result.active).toBe(true);
      expect(result.version).toBe(2);
    });

    it("recusa administrador não encontrado", async () => {
      await expect(service(test.db).activate("00000000-0000-0000-0000-000000000000", 1, ACTOR)).rejects.toMatchObject({
        code: "ADMIN_NOT_FOUND",
      });
    });
  });

  describe("deactivate (RF-90, RF-91, RF-92, RN-A11, RN-A12, RN-A13)", () => {
    it("desativa um administrador ativo quando há outro ativo", async () => {
      const result = await service(test.db).deactivate(SECOND_ID, 1, ACTOR);
      expect(result.active).toBe(false);
      expect(result.version).toBe(2);
    });

    it("encerra as sessões da conta desativada (RF-91)", async () => {
      // Insere uma sessão para maria
      await test.db.insert(sessions).values({
        id: "sessao-teste",
        role: "ADMIN",
        adminUserId: SECOND_ID,
        ip: "203.0.113.7",
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
        lastSeenAt: new Date(),
      });
      await service(test.db).deactivate(SECOND_ID, 1, ACTOR);
      const remaining = await test.db.select().from(sessions).where(eq(sessions.adminUserId, SECOND_ID));
      expect(remaining).toHaveLength(0);
    });

    it("não desativa a última conta ativa (RN-A12)", async () => {
      await test.db.update(adminUsers).set({ active: false }).where(eq(adminUsers.id, SECOND_ID));
      await expect(service(test.db).deactivate(ADMIN_ID, 1, ACTOR)).rejects.toMatchObject({
        code: "LAST_ACTIVE_ADMIN",
      });
    });

    it("não desativa administrador já inativo", async () => {
      await test.db.update(adminUsers).set({ active: false }).where(eq(adminUsers.id, SECOND_ID));
      await expect(service(test.db).deactivate(SECOND_ID, 1, ACTOR)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });
    });

    it("recusa versão conflitante", async () => {
      await expect(service(test.db).deactivate(SECOND_ID, 99, ACTOR)).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });
    });
  });
});
