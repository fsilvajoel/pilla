import type { ReactElement } from "react";
import { DefaultTermsForm } from "@/components/settings/default-terms-form";
import { PixReceiverForm } from "@/components/settings/pix-receiver-form";
import { PageHeader } from "@/components/shared/page-header";
import { getDefaultTerms, getPixReceiver } from "@/lib/api/settings";
import { savePixReceiverAction, updateDefaultTermsAction } from "./actions";

/** Lê a API a cada pedido: os parâmetros vigentes mudam e não podem ser prerenderizados. */
export const dynamic = "force-dynamic";

export default async function ConfiguracoesPage(): Promise<ReactElement> {
  const [terms, pixReceiver] = await Promise.all([getDefaultTerms(), getPixReceiver()]);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Configurações" description="Chave Pix de recebimento e parâmetros padrão dos contratos" />
      <section aria-labelledby="pix-receiver-title" className="flex flex-col gap-4">
        <h2 id="pix-receiver-title" className="text-lg font-semibold">
          Chave Pix de recebimento
        </h2>
        <PixReceiverForm initial={pixReceiver} onSave={savePixReceiverAction} />
      </section>
      <section aria-labelledby="default-terms-title" className="flex flex-col gap-4">
        <h2 id="default-terms-title" className="text-lg font-semibold">
          Parâmetros padrão dos contratos
        </h2>
        <DefaultTermsForm terms={terms} onSave={updateDefaultTermsAction} />
      </section>
    </div>
  );
}
