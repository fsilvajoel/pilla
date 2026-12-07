"use server";

import { revalidatePath } from "next/cache";
import { pixReceiverRequest, updateDefaultTermsRequest } from "@pilla/schemas";
import { savePixReceiver, updateDefaultTerms } from "@/lib/api/settings";
import { toActionError } from "@/lib/people-action-result";
import type { SettingsActionResult } from "@/components/settings/default-terms-form";
import type { PixReceiverActionResult } from "@/components/settings/pix-receiver-form";

/** Grava a nova vigência dos parâmetros padrão (RF-40). A entrada é revalidada aqui com o schema da API. */
export async function updateDefaultTermsAction(input: unknown): Promise<SettingsActionResult> {
  const parsed = updateDefaultTermsRequest.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos.", fieldErrors: {} };
  }
  try {
    const terms = await updateDefaultTerms(parsed.data);
    revalidatePath("/configuracoes");
    return { ok: true, terms };
  } catch (error) {
    const { message, fieldErrors } = toActionError(error);
    return { ok: false, message, fieldErrors };
  }
}

const PIX_RECEIVER_CONFLICT = "A chave foi alterada em outra sessão. Recarregue a página e tente de novo.";

/** Grava a chave Pix de recebimento do sistema (RF-67, ADR-0020). `version` é a que a tela leu. */
export async function savePixReceiverAction(input: unknown, version: number): Promise<PixReceiverActionResult> {
  const parsed = pixReceiverRequest.safeParse(input);
  if (!parsed.success || !Number.isInteger(version) || version < 0) {
    return { ok: false, message: "Confira os campos.", fieldErrors: {} };
  }
  try {
    const saved = await savePixReceiver(parsed.data, version);
    revalidatePath("/configuracoes");
    return { ok: true, saved };
  } catch (error) {
    const { code, message, fieldErrors } = toActionError(error);
    return { ok: false, message: code === "VERSION_CONFLICT" ? PIX_RECEIVER_CONFLICT : message, fieldErrors };
  }
}
