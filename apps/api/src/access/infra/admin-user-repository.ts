import { and, asc, eq, ilike, sql } from "drizzle-orm";
import type { Database } from "../../db/database";
import { adminUsers } from "./schema";

/** Dados do administrador que o login precisa; o hash nunca sai da camada de aplicação. */
export type AdminCredentials = {
  readonly id: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly active: boolean;
};

/** Linha de listagem de administrador (sem senha nem hash). */
export type AdminUserListRow = {
  readonly id: string;
  readonly username: string;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly lastLoginAt: Date | null;
  readonly version: number;
};

export function adminUserRepository(db: Database) {
  return {
    async findByUsername(username: string): Promise<AdminCredentials | null> {
      const rows = await db
        .select({
          id: adminUsers.id,
          username: adminUsers.username,
          passwordHash: adminUsers.passwordHash,
          active: adminUsers.active,
        })
        .from(adminUsers)
        .where(eq(adminUsers.username, username));
      return rows[0] ?? null;
    },
    /** Primeiro administrador ativo (usuário mais antigo); só para o modo sem autenticação de desenvolvimento. */
    async findFirstActive(): Promise<{ readonly id: string; readonly username: string } | null> {
      const rows = await db
        .select({ id: adminUsers.id, username: adminUsers.username })
        .from(adminUsers)
        .where(eq(adminUsers.active, true))
        .orderBy(asc(adminUsers.createdAt), asc(adminUsers.username))
        .limit(1);
      return rows[0] ?? null;
    },
    async setLastLogin(id: string, at: Date): Promise<void> {
      await db.update(adminUsers).set({ lastLoginAt: at }).where(eq(adminUsers.id, id));
    },
    /** Lista administradores com busca case-insensitive por login e filtro por estado ativo/inativo. */
    async list(params: { search?: string | undefined; active?: boolean | undefined }): Promise<AdminUserListRow[]> {
      const conditions = [];
      if (params.search) {
        conditions.push(ilike(adminUsers.username, `%${params.search}%`));
      }
      if (params.active !== undefined) {
        conditions.push(eq(adminUsers.active, params.active));
      }
      const rows = await db
        .select({
          id: adminUsers.id,
          username: adminUsers.username,
          active: adminUsers.active,
          createdAt: adminUsers.createdAt,
          lastLoginAt: adminUsers.lastLoginAt,
          version: adminUsers.version,
        })
        .from(adminUsers)
        .where(conditions.length ? sql`${sql.join(conditions, sql` AND `)}` : undefined)
        .orderBy(asc(adminUsers.createdAt), asc(adminUsers.username));
      return rows;
    },
    /** Conta administradores ativos, excluindo um id específico (proteção da última conta ativa, RN-A12). */
    async countActiveExcluding(excludeId: string): Promise<number> {
      return db.$count(adminUsers, and(eq(adminUsers.active, true), sql`${adminUsers.id} <> ${excludeId}`));
    },
    /** Busca administrador por id (sem senha nem hash). */
    async findById(id: string): Promise<AdminUserListRow | null> {
      const rows = await db
        .select({
          id: adminUsers.id,
          username: adminUsers.username,
          active: adminUsers.active,
          createdAt: adminUsers.createdAt,
          lastLoginAt: adminUsers.lastLoginAt,
          version: adminUsers.version,
        })
        .from(adminUsers)
        .where(eq(adminUsers.id, id));
      return rows[0] ?? null;
    },
    /** Verifica se existe outro administrador com o mesmo login (case-insensitive), excluindo o próprio id. */
    async usernameExistsExcluding(username: string, excludeId: string | null): Promise<boolean> {
      const conditions = [sql`lower(${adminUsers.username}) = lower(${username})`];
      if (excludeId) {
        conditions.push(sql`${adminUsers.id} <> ${excludeId}`);
      }
      const rows = await db
        .select({ id: adminUsers.id })
        .from(adminUsers)
        .where(sql`${sql.join(conditions, sql` AND `)}`);
      return rows.length > 0;
    },
    /** Insere um novo administrador. */
    async insert(row: {
      id: string;
      username: string;
      passwordHash: string;
      active: boolean;
      version: number;
    }): Promise<void> {
      await db.insert(adminUsers).values({
        id: row.id,
        username: row.username,
        passwordHash: row.passwordHash,
        active: row.active,
        version: row.version,
      });
    },
    /** Atualiza o login de um administrador com controle de versão otimista. Retorna false se não encontrado ou versão conflitante. */
    async updateUsername(id: string, username: string, version: number): Promise<boolean> {
      const updated = await db
        .update(adminUsers)
        .set({ username, updatedAt: new Date(), version: version + 1 })
        .where(and(eq(adminUsers.id, id), eq(adminUsers.version, version)))
        .returning();
      return updated.length > 0;
    },
    /** Trava as contas ativas até o fim da transação, em ordem de id para não haver deadlock (RN-A12). */
    async lockActive(): Promise<void> {
      await db
        .select({ id: adminUsers.id })
        .from(adminUsers)
        .where(eq(adminUsers.active, true))
        .orderBy(asc(adminUsers.id))
        .for("update");
    },
    /** Ativa ou desativa um administrador com controle de versão otimista. Retorna false se não encontrado ou versão conflitante. */
    async setActive(id: string, active: boolean, version: number): Promise<boolean> {
      const updated = await db
        .update(adminUsers)
        .set({ active, updatedAt: new Date(), version: version + 1 })
        .where(and(eq(adminUsers.id, id), eq(adminUsers.version, version)))
        .returning();
      return updated.length > 0;
    },
  };
}
