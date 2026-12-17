import { and, eq } from "drizzle-orm";
import { ProblemException } from "../../core/http/problem-exception";
import { recordAudit } from "../../core/public/audit";
import { newId } from "../../core/public/ids";
import type { Database } from "../../db/database";
import { hashPassword } from "../domain/password";
import { adminUserRepository } from "../infra/admin-user-repository";
import { sessionRepository } from "../infra/session-repository";
import { adminUsers } from "../infra/schema";

const NOT_FOUND_DETAIL = "Administrador não encontrado.";
const DUPLICATE_USERNAME_DETAIL = "Este login já está em uso.";
const LAST_ACTIVE_ADMIN_DETAIL = "Não é possível desativar o último administrador ativo.";
const VERSION_CONFLICT_DETAIL = "Este administrador foi alterado por outro usuário. Recarregue e tente novamente.";

/** Resultado de criação de administrador. */
export type CreateAdminUserResult = {
  readonly id: string;
  readonly username: string;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly version: number;
};

/** Resultado de consulta de administrador. */
export type AdminUserResult = {
  readonly id: string;
  readonly username: string;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly lastLoginAt: Date | null;
  readonly version: number;
};

/** Busca a conta ou falha com ADMIN_NOT_FOUND. */
async function requireAdmin(repo: ReturnType<typeof adminUserRepository>, id: string): Promise<AdminUserResult> {
  const row = await repo.findById(id);
  if (row === null) throw new ProblemException("ADMIN_NOT_FOUND", NOT_FOUND_DETAIL);
  return row;
}

/** Serviço de gerenciamento de administradores (RF-80 a RF-92, RN-A06 a RN-A14). */
export function adminUsersService(db: Database) {
  const repo = adminUserRepository(db);
  const sessionsRepo = sessionRepository(db);

  /** Lista administradores com busca e filtro (RF-80, RF-81, RF-82, RF-83). */
  const list = async (params: {
    search?: string | undefined;
    active?: boolean | undefined;
  }): Promise<AdminUserResult[]> => {
    const rows = await repo.list(params);
    return rows.map((row) => ({
      id: row.id,
      username: row.username,
      active: row.active,
      createdAt: row.createdAt,
      lastLoginAt: row.lastLoginAt,
      version: row.version,
    }));
  };

  /** Cria um novo administrador (RF-85, RN-A06, RN-A07, RN-A08, RN-A09, RN-A13). */
  const create = async (
    input: { username: string; password: string },
    actor: { adminUserId: string; ip: string | null },
  ): Promise<CreateAdminUserResult> => {
    const username = input.username.trim();
    if (await repo.usernameExistsExcluding(username, null)) {
      throw new ProblemException("DUPLICATE_USERNAME", DUPLICATE_USERNAME_DETAIL);
    }

    const passwordHash = await hashPassword(input.password);
    const id = newId();
    await repo.insert({ id, username, passwordHash, active: true, version: 1 });

    const now = new Date();
    await recordAudit(db, {
      id: newId(),
      actorType: "ADMIN",
      actorId: actor.adminUserId,
      action: "ADMIN_USER_CREATED",
      entityType: "admin_user",
      entityId: id,
      before: null,
      after: { username, active: true },
      at: now,
      ip: actor.ip,
    });

    return { id, username, active: true, createdAt: now, version: 1 };
  };

  /** Altera o login de um administrador (RF-86, RN-A07, RN-A13). */
  const updateUsername = async (
    id: string,
    input: { username: string; version: number },
    actor: { adminUserId: string; ip: string | null },
  ): Promise<AdminUserResult> => {
    const username = input.username.trim();
    const current = await requireAdmin(repo, id);

    if (await repo.usernameExistsExcluding(username, id)) {
      throw new ProblemException("DUPLICATE_USERNAME", DUPLICATE_USERNAME_DETAIL);
    }

    const updated = await repo.updateUsername(id, username, input.version);
    if (!updated) {
      throw new ProblemException("VERSION_CONFLICT", VERSION_CONFLICT_DETAIL);
    }

    const now = new Date();
    await recordAudit(db, {
      id: newId(),
      actorType: "ADMIN",
      actorId: actor.adminUserId,
      action: "ADMIN_USERNAME_UPDATED",
      entityType: "admin_user",
      entityId: id,
      before: { username: current.username },
      after: { username },
      at: now,
      ip: actor.ip,
    });

    return requireAdmin(repo, id);
  };

  /** Redefine a senha de outro administrador e encerra suas sessões (RF-88, RN-A08, RN-A10, RN-A13). */
  const resetPassword = async (
    id: string,
    input: { password: string; version: number },
    actor: { adminUserId: string; ip: string | null },
  ): Promise<{ id: string }> => {
    const current = await requireAdmin(repo, id);

    if (current.version !== input.version) {
      throw new ProblemException("VERSION_CONFLICT", VERSION_CONFLICT_DETAIL);
    }

    const passwordHash = await hashPassword(input.password);
    const updated = await db
      .update(adminUsers)
      .set({ passwordHash, updatedAt: new Date(), version: current.version + 1 })
      .where(and(eq(adminUsers.id, id), eq(adminUsers.version, current.version)))
      .returning();

    if (updated.length === 0) {
      throw new ProblemException("VERSION_CONFLICT", VERSION_CONFLICT_DETAIL);
    }

    // Encerra todas as sessões ADMIN da conta afetada (RN-A10).
    await sessionsRepo.removeByAdminUserId(id);

    const now = new Date();
    await recordAudit(db, {
      id: newId(),
      actorType: "ADMIN",
      actorId: actor.adminUserId,
      action: "ADMIN_PASSWORD_RESET",
      entityType: "admin_user",
      entityId: id,
      before: null,
      after: { active: current.active },
      at: now,
      ip: actor.ip,
    });

    return { id };
  };

  /** Ativa um administrador desativado (RF-89, RN-A13). */
  const activate = async (
    id: string,
    version: number,
    actor: { adminUserId: string; ip: string | null },
  ): Promise<AdminUserResult> => {
    await requireAdmin(repo, id);

    const updated = await repo.setActive(id, true, version);
    if (!updated) {
      throw new ProblemException("VERSION_CONFLICT", VERSION_CONFLICT_DETAIL);
    }

    const now = new Date();
    await recordAudit(db, {
      id: newId(),
      actorType: "ADMIN",
      actorId: actor.adminUserId,
      action: "ADMIN_USER_ACTIVATED",
      entityType: "admin_user",
      entityId: id,
      before: { active: false },
      after: { active: true },
      at: now,
      ip: actor.ip,
    });

    return requireAdmin(repo, id);
  };

  /** Desativa um administrador, protegendo a última conta ativa (RF-90, RF-91, RF-92, RN-A11, RN-A12, RN-A13). */
  const deactivate = async (
    id: string,
    version: number,
    actor: { adminUserId: string; ip: string | null },
  ): Promise<AdminUserResult> => {
    return db.transaction(async (tx) => {
      const txRepo = adminUserRepository(tx);
      const txSessions = sessionRepository(tx);
      // Trava antes de ler: duas desativações simultâneas não podem zerar as contas ativas (RN-A12).
      await txRepo.lockActive();
      const current = await requireAdmin(txRepo, id);
      if (!current.active) {
        throw new ProblemException("VALIDATION_FAILED", "Administrador já está inativo.");
      }

      // Verifica que permanece pelo menos uma conta ativa excluindo o alvo.
      const activeCount = await txRepo.countActiveExcluding(id);
      if (activeCount === 0) {
        throw new ProblemException("LAST_ACTIVE_ADMIN", LAST_ACTIVE_ADMIN_DETAIL);
      }

      const updated = await txRepo.setActive(id, false, version);
      if (!updated) {
        throw new ProblemException("VERSION_CONFLICT", VERSION_CONFLICT_DETAIL);
      }

      // Encerra sessões da conta desativada (RF-91).
      await txSessions.removeByAdminUserId(id);

      const now = new Date();
      await recordAudit(tx, {
        id: newId(),
        actorType: "ADMIN",
        actorId: actor.adminUserId,
        action: "ADMIN_USER_DEACTIVATED",
        entityType: "admin_user",
        entityId: id,
        before: { active: true },
        after: { active: false },
        at: now,
        ip: actor.ip,
      });

      return requireAdmin(txRepo, id);
    });
  };

  return { list, create, updateUsername, resetPassword, activate, deactivate };
}
