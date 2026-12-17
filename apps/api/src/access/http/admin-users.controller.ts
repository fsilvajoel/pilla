import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from "@nestjs/common";
import {
  adminUserListQuery,
  adminUserListResponse,
  adminUserResponse,
  activateDeactivateRequest,
  createAdminUserRequest,
  idSchema,
  resetPasswordRequest,
  type ActivateDeactivateRequest,
  type AdminUserListQuery,
  type AdminUserListResponse,
  type AdminUserResponse,
  type CreateAdminUserRequest,
  type ResetPasswordRequest,
  type UpdateAdminUserRequest,
  updateAdminUserRequest,
} from "@pilla/schemas";
import { CurrentActor } from "../../core/http/actor";
import { ZodValidationPipe } from "../../core/http/zod-validation.pipe";
import type { RequestActor } from "../../core/public/actor";
import { DATABASE, type Database } from "../../db/database";
import { adminUsersService } from "../application/admin-users.service";

type AdminUserData = {
  readonly id: string;
  readonly username: string;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly lastLoginAt?: Date | null;
  readonly version: number;
};

/** Datas saem em ISO 8601, como o contrato exige; senha e hash nunca entram (RN-A08). */
function toResponse(row: AdminUserData): AdminUserResponse {
  return adminUserResponse.parse({
    id: row.id,
    username: row.username,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    version: row.version,
  });
}

/** Gerenciamento de contas ADMIN (RF-80 a RF-92). Todas as rotas exigem sessão ADMIN (guard global). */
@Controller("admin-users")
export class AdminUsersController {
  private readonly db: Database;

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db;
  }

  /** Lista administradores com busca e filtro (RF-80, RF-81, RF-82, RF-83). */
  @Get()
  async list(
    @CurrentActor() _actor: RequestActor,
    @Query(new ZodValidationPipe<AdminUserListQuery>(adminUserListQuery)) query: AdminUserListQuery,
  ): Promise<AdminUserListResponse> {
    const service = adminUsersService(this.db);
    const rows = await service.list({
      search: query.search,
      active: query.active === "true" ? true : query.active === "false" ? false : undefined,
    });
    return adminUserListResponse.parse({ items: rows.map(toResponse) });
  }

  /** Cria um novo administrador (RF-85, RN-A06 a RN-A09, RN-A13). */
  @Post()
  async create(
    @CurrentActor() actor: RequestActor,
    @Body(new ZodValidationPipe<CreateAdminUserRequest>(createAdminUserRequest)) body: CreateAdminUserRequest,
  ): Promise<AdminUserResponse> {
    const service = adminUsersService(this.db);
    const result = await service.create(
      { username: body.username, password: body.password },
      {
        adminUserId: actor.adminUserId,
        ip: actor.ip,
      },
    );
    return toResponse(result);
  }

  /** Altera o login de um administrador (RF-86, RN-A07, RN-A13). */
  @Patch(":id")
  async updateUsername(
    @Param("id", new ZodValidationPipe<string>(idSchema)) id: string,
    @CurrentActor() actor: RequestActor,
    @Body(new ZodValidationPipe<UpdateAdminUserRequest>(updateAdminUserRequest)) body: UpdateAdminUserRequest,
  ): Promise<AdminUserResponse> {
    const service = adminUsersService(this.db);
    const result = await service.updateUsername(
      id,
      { username: body.username, version: body.version },
      {
        adminUserId: actor.adminUserId,
        ip: actor.ip,
      },
    );
    return toResponse(result);
  }

  /** Redefine a senha de outro administrador e encerra suas sessões (RF-88, RN-A08, RN-A10, RN-A13). */
  @Post(":id/reset-password")
  @HttpCode(200)
  async resetPassword(
    @Param("id", new ZodValidationPipe<string>(idSchema)) id: string,
    @CurrentActor() actor: RequestActor,
    @Body(new ZodValidationPipe<ResetPasswordRequest>(resetPasswordRequest)) body: ResetPasswordRequest,
  ): Promise<{ id: string }> {
    const service = adminUsersService(this.db);
    await service.resetPassword(
      id,
      { password: body.password, version: body.version },
      {
        adminUserId: actor.adminUserId,
        ip: actor.ip,
      },
    );
    return { id };
  }

  /** Ativa um administrador desativado (RF-89, RN-A13). */
  @Patch(":id/activate")
  async activate(
    @Param("id", new ZodValidationPipe<string>(idSchema)) id: string,
    @CurrentActor() actor: RequestActor,
    @Body(new ZodValidationPipe<ActivateDeactivateRequest>(activateDeactivateRequest)) body: ActivateDeactivateRequest,
  ): Promise<AdminUserResponse> {
    const service = adminUsersService(this.db);
    const result = await service.activate(id, body.version, {
      adminUserId: actor.adminUserId,
      ip: actor.ip,
    });
    return toResponse(result);
  }

  /** Desativa um administrador, protegendo a última conta ativa (RF-90 a RF-92, RN-A11, RN-A12, RN-A13). */
  @Patch(":id/deactivate")
  async deactivate(
    @Param("id", new ZodValidationPipe<string>(idSchema)) id: string,
    @CurrentActor() actor: RequestActor,
    @Body(new ZodValidationPipe<ActivateDeactivateRequest>(activateDeactivateRequest)) body: ActivateDeactivateRequest,
  ): Promise<AdminUserResponse> {
    const service = adminUsersService(this.db);
    const result = await service.deactivate(id, body.version, {
      adminUserId: actor.adminUserId,
      ip: actor.ip,
    });
    return toResponse(result);
  }
}
