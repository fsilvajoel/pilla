import { accountSummarySchema, type AccountPixKeyRequest, type AccountSummary } from "@pilla/schemas";
import { ProblemException } from "../../core/http/problem-exception";
import type { RequestActor } from "../../core/public/actor";
import { recordAudit } from "../../core/public/audit";
import type { Database } from "../../db/database";
import { pixKeyExists } from "../../people/public/pix-key-exists";
import { findAccountSummary, lockAccountPixKey, updateAccountPixKey } from "../infra/account-repository";
import { nextId } from "./monotonic-id";

/**
 * Vincula (ou, com `null`, desvincula) a chave Pix da conta (RF-67, ADR-0018). A versão do `If-Match` é conferida com
 * a conta travada; a chave precisa existir em `people`. Grava a conta e a auditoria ADMIN na mesma transação (ADR-0006).
 */
export async function setAccountPixKey(
  db: Database,
  accountId: string,
  request: AccountPixKeyRequest,
  expectedVersion: number | null,
  now: Date,
  actor: RequestActor,
): Promise<AccountSummary> {
  await db.transaction(async (tx) => {
    const current = await lockAccountPixKey(tx, accountId);
    if (current === null) throw new ProblemException("NOT_FOUND", "Recurso não encontrado.");
    if (expectedVersion === null || expectedVersion !== current.version) {
      throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");
    }
    if (request.pixKeyId !== null && !(await pixKeyExists(tx, request.pixKeyId))) {
      throw new ProblemException("PIX_KEY_NOT_FOUND", "Chave Pix não encontrada.");
    }
    await updateAccountPixKey(tx, accountId, request.pixKeyId, current.version + 1, now);
    await recordAudit(tx, {
      id: nextId(),
      actorType: "ADMIN",
      actorId: actor.adminUserId,
      action: "account.pix_key_changed",
      entityType: "account",
      entityId: accountId,
      before: { pixKeyId: current.pixKeyId },
      after: { pixKeyId: request.pixKeyId },
      at: now,
      ip: actor.ip,
    });
  });
  const summary = await findAccountSummary(db, accountId);
  if (summary === null) throw new Error("account vanished after the pix key update");
  return accountSummarySchema.parse(summary);
}
