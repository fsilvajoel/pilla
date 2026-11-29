"use client";

import { useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PersonSummary, PixKey, PixKeyType } from "@pilla/schemas";
import { maskPixKey } from "@/components/people/masks";
import { ReferrerPicker } from "@/components/people/referrer-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type PixKeyDialogProps = {
  readonly accountId: string;
  /** versão da conta, enviada em `If-Match` */
  readonly version: number;
  /** chave hoje vinculada à conta, ou `null` */
  readonly pixKeyId: string | null;
  readonly searchPeople: (term: string) => Promise<readonly PersonSummary[]>;
  readonly loadPixKeys: (personId: string) => Promise<readonly PixKey[]>;
  readonly onSave: (
    accountId: string,
    version: number,
    pixKeyId: string | null,
  ) => Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>;
};

const TYPE_LABEL: Readonly<Record<PixKeyType, string>> = {
  CPF: "CPF",
  CNPJ: "CNPJ",
  EMAIL: "E-mail",
  PHONE: "Telefone",
  RANDOM: "Chave aleatória",
};

/**
 * "Chave Pix" da conta (RF-67, ADR-0018): mostra se há chave vinculada, escolhe uma entre as de uma pessoa ou desvincula.
 * O cliente verá a chave no copia e cola do portal, daí a recomendação de chave aleatória.
 */
export function PixKeyDialog({
  accountId,
  version,
  pixKeyId,
  searchPeople,
  loadPixKeys,
  onSave,
}: PixKeyDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState<PersonSummary | null>(null);
  const [keys, setKeys] = useState<readonly PixKey[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function changeOpen(next: boolean): void {
    if (next) {
      setPerson(null);
      setKeys(null);
      setError(null);
    }
    setOpen(next);
  }

  async function choosePerson(chosen: PersonSummary | null): Promise<void> {
    setPerson(chosen);
    setKeys(null);
    setError(null);
    if (chosen !== null) setKeys(await loadPixKeys(chosen.id));
  }

  async function save(next: string | null): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await onSave(accountId, version, next);
      if (result.ok) {
        toast.success(next === null ? "Chave desvinculada." : "Chave vinculada.");
        setOpen(false);
        router.refresh();
        return;
      }
      setError(result.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          changeOpen(true);
        }}
      >
        Chave Pix
      </Button>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Chave Pix da conta</DialogTitle>
            <DialogDescription>
              {pixKeyId === null ? "Nenhuma chave vinculada." : "Há uma chave vinculada."} O cliente vê a chave no Pix
              copia e cola: prefira uma chave aleatória, que não expõe CPF, telefone nem e-mail.
            </DialogDescription>
          </DialogHeader>
          <ReferrerPicker
            selected={person}
            onSelect={(chosen) => {
              void choosePerson(chosen);
            }}
            search={searchPeople}
            label="Dono da chave"
            placeholder="Buscar pessoa por nome ou CPF"
          />
          {person !== null && keys === null && <p className="text-sm text-muted-foreground">Carregando chaves…</p>}
          {keys !== null && keys.length === 0 && (
            <p className="text-sm text-muted-foreground">Essa pessoa não tem chave Pix cadastrada.</p>
          )}
          {keys !== null && keys.length > 0 && (
            <ul className="divide-y rounded-md border" aria-label="Chaves da pessoa">
              {keys.map((key) => (
                <li key={key.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block text-muted-foreground">{TYPE_LABEL[key.type]}</span>
                    <span className="block break-all">{maskPixKey(key.type, key.value)}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || key.id === pixKeyId}
                    onClick={() => {
                      void save(key.id);
                    }}
                  >
                    {key.id === pixKeyId ? "Vinculada" : "Vincular"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {error !== null && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                changeOpen(false);
              }}
            >
              Voltar
            </Button>
            {pixKeyId !== null && (
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => {
                  void save(null);
                }}
              >
                Desvincular
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
