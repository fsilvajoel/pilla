"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { accountEntryRequest, idSchema, isoDateSchema, type AccountStatementEntry } from "@pilla/schemas";
import { toEntryActionError, type EntryActionResult } from "@/components/treasury/entry-actions";
import { createAccountEntry, getAccountStatement, type AccountStatementParams } from "@/lib/api/treasury";
import { STATEMENT_PAGE_SIZE } from "@/components/treasury/statement-pages";

/** Grava aporte, retirada ou ajuste (RF-30); a mesma `Idempotency-Key` repete o mesmo lançamento. */
export async function createEntryAction(
  accountId: string,
  input: unknown,
  idempotencyKey: string,
): Promise<EntryActionResult> {
  const parsed = accountEntryRequest.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key !== "" && fieldErrors[key] === undefined) fieldErrors[key] = issue.message;
    }
    return { ok: false, code: "VALIDATION_FAILED", message: "Confira os campos do lançamento.", fieldErrors };
  }
  try {
    const data = await createAccountEntry(accountId, parsed.data, idempotencyKey);
    revalidatePath("/caixa");
    return { ok: true, data };
  } catch (error) {
    return toEntryActionError(error);
  }
}

/** Resultado da próxima página do extrato (RF-31). */
export type StatementPageResult =
  | { readonly ok: true; readonly items: readonly AccountStatementEntry[]; readonly nextCursor: string | null }
  | { readonly ok: false; readonly message: string };

const loadMoreStatementSchema = z.object({
  accountId: idSchema,
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  cursor: z.string().min(1, "Informe o cursor da próxima página.").max(100, "O cursor deve ter até 100 caracteres."),
});

/** Próxima página do extrato da conta (RF-31): valida as entradas e busca `limit: STATEMENT_PAGE_SIZE` itens a partir do cursor. */
export async function loadMoreStatementAction(
  accountId: string,
  from: string | undefined,
  to: string | undefined,
  cursor: string | null,
): Promise<StatementPageResult> {
  // datas não preenchidas via URL chegam como texto vazio: trata como ausente antes de validar
  const input = { accountId, from: from === "" ? undefined : from, to: to === "" ? undefined : to, cursor };
  const parsed = loadMoreStatementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Confira os filtros do extrato e tente de novo." };
  }
  try {
    const params: AccountStatementParams = { limit: STATEMENT_PAGE_SIZE, cursor: parsed.data.cursor };
    if (parsed.data.from !== undefined) params.from = parsed.data.from;
    if (parsed.data.to !== undefined) params.to = parsed.data.to;
    const statement = await getAccountStatement(parsed.data.accountId, params);
    return { ok: true, items: statement.items, nextCursor: statement.nextCursor };
  } catch {
    return { ok: false, message: "Não foi possível carregar a próxima página do extrato. Tente de novo." };
  }
}
