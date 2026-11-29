import { Body, Controller, Get, Headers, Inject, Param, Post, Put, Query } from "@nestjs/common";
import {
  accountEntryRequest,
  accountPixKeyRequest,
  accountStatementQuery,
  idSchema,
  type AccountEntryRequest,
  type AccountEntryResponse,
  type AccountListResponse,
  type AccountPixKeyRequest,
  type AccountStatementQuery,
  type AccountStatementResponse,
  type AccountSummary,
} from "@pilla/schemas";
import { z } from "zod";
import { CurrentActor } from "../../core/http/actor";
import type { RequestActor } from "../../core/public/actor";
import { ProblemException } from "../../core/http/problem-exception";
import { ZodValidationPipe } from "../../core/http/zod-validation.pipe";
import { DATABASE, type Database } from "../../db/database";
import { accountStatement } from "../application/account-statement";
import { createAccountEntry } from "../application/create-account-entry";
import { listAccountSummaries } from "../application/list-accounts";
import { setAccountPixKey } from "../application/set-account-pix-key";

const idempotencyKeySchema = z.string().min(1).max(100).optional();

function idempotencyKeyOf(header: string | undefined): string | undefined {
  const key = idempotencyKeySchema.safeParse(header);
  if (!key.success) {
    throw new ProblemException("VALIDATION_FAILED", "Dados inválidos.", [
      { field: "Idempotency-Key", message: "Use de 1 a 100 caracteres." },
    ]);
  }
  return key.data;
}

/** Versão do cabeçalho `If-Match` (`3` ou `"3"`); null quando falta ou não é um inteiro (E10 D9). */
function ifMatchVersion(header: string | undefined): number | null {
  const match = /^"?(\d+)"?$/.exec(header?.trim() ?? "");
  return match?.[1] === undefined ? null : Number(match[1]);
}

@Controller("accounts")
export class AccountsController {
  private readonly db: Database;

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db;
  }

  @Get()
  list(): Promise<AccountListResponse> {
    return listAccountSummaries(this.db);
  }

  /** Vincula ou desvincula a chave Pix da conta (RF-67): `If-Match` com a versão da conta e `{pixKeyId}`. */
  @Put(":id/pix-key")
  setPixKey(
    @Param("id", new ZodValidationPipe<string>(idSchema)) id: string,
    @Headers("if-match") ifMatch: string | undefined,
    @Body(new ZodValidationPipe<AccountPixKeyRequest>(accountPixKeyRequest)) body: AccountPixKeyRequest,
    @CurrentActor() actor: RequestActor,
  ): Promise<AccountSummary> {
    return setAccountPixKey(this.db, id, body, ifMatchVersion(ifMatch), new Date(), actor);
  }

  /** Aporte, retirada ou ajuste (RF-30); `Idempotency-Key` opcional repete o mesmo lançamento. */
  @Post(":id/entries")
  createEntry(
    @Param("id", new ZodValidationPipe<string>(idSchema)) id: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe<AccountEntryRequest>(accountEntryRequest)) body: AccountEntryRequest,
    @CurrentActor() actor: RequestActor,
  ): Promise<AccountEntryResponse> {
    return createAccountEntry(this.db, id, body, idempotencyKeyOf(idempotencyKey), new Date(), actor);
  }

  @Get(":id/entries")
  entries(
    @Param("id", new ZodValidationPipe<string>(idSchema)) id: string,
    @Query(new ZodValidationPipe<AccountStatementQuery>(accountStatementQuery)) query: AccountStatementQuery,
  ): Promise<AccountStatementResponse> {
    return accountStatement(this.db, id, query);
  }
}
