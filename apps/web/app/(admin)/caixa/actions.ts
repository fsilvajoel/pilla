"use server";

import { revalidatePath } from "next/cache";
import { accountEntryRequest, accountPixKeyRequest, idSchema, type PixKey } from "@pilla/schemas";
import { toEntryActionError, type EntryActionResult } from "@/components/treasury/entry-actions";
import { toActionError } from "@/lib/people-action-result";
import { getPerson } from "@/lib/api/people";
import { createAccountEntry, setAccountPixKey } from "@/lib/api/treasury";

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

/** Resultado de vincular ou desvincular a chave Pix da conta (RF-67). */
export type PixKeyActionResult =
  { readonly ok: true } | { readonly ok: false; readonly code: string | null; readonly message: string };

/** Textos em pt-BR dos erros da chave Pix da conta; o resto usa o texto da API. */
const PIX_KEY_MESSAGES: Readonly<Record<string, string>> = {
  VERSION_CONFLICT: "A conta mudou. Recarregue a tela e tente de novo.",
  PIX_KEY_NOT_FOUND: "Essa chave não existe mais. Escolha outra.",
  NOT_FOUND: "Conta não encontrada.",
};

/** Vincula a chave Pix à conta, ou desvincula com `null` (RF-67, ADR-0018). */
export async function setAccountPixKeyAction(
  accountId: string,
  version: number,
  pixKeyId: string | null,
): Promise<PixKeyActionResult> {
  const parsed = accountPixKeyRequest.safeParse({ pixKeyId });
  if (!parsed.success) return { ok: false, code: "VALIDATION_FAILED", message: "Escolha uma chave válida." };
  try {
    await setAccountPixKey(accountId, version, parsed.data);
    revalidatePath("/caixa");
    return { ok: true };
  } catch (error) {
    const failure = toActionError(error);
    const own = failure.code === null ? undefined : PIX_KEY_MESSAGES[failure.code];
    return { ok: false, code: failure.code, message: own ?? failure.message };
  }
}

/** Chaves Pix de uma pessoa, para escolher a da conta; falha vira lista vazia. */
export async function listPersonPixKeysAction(personId: string): Promise<readonly PixKey[]> {
  if (!idSchema.safeParse(personId).success) return [];
  try {
    return (await getPerson(personId)).pixKeys;
  } catch {
    return [];
  }
}
