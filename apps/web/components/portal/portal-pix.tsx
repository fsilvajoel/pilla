"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { createPixChargeAction, notifyPixChargeAction } from "@/app/(portal)/portal/contratos/[id]/pix-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { PixChargeOption, PixChargeResponse, PortalPixOptionsResponse } from "@/lib/api/portal";
import { copyText } from "@/lib/copy-text";
import { formatReais } from "@/lib/portal-format";
import { portalTexts } from "@/lib/portal-texts";

interface Props {
  loanId: string;
  pix: PortalPixOptionsResponse;
}

/** Bloco "Pagar com Pix" (ADR-0018, RF-65, RF-66). A chave só aparece dentro do copia e cola (E18 D8). */
export function PortalPix({ loanId, pix }: Props): ReactElement | null {
  const t = portalTexts.detail.pix;
  const router = useRouter();
  const [charge, setCharge] = useState<PixChargeResponse | null>(null);
  const [notified, setNotified] = useState(false);
  const [busy, setBusy] = useState<PixChargeOption | "notify" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const codeRef = useRef<HTMLParagraphElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const busyRef = useRef(false);

  // Depois de gerar, o foco vai para o código; ao trocar para "em conferência", para o título.
  useEffect(() => {
    if (charge !== null) codeRef.current?.focus();
  }, [charge]);
  useEffect(() => {
    if (notified) titleRef.current?.focus();
  }, [notified]);

  if (pix.pendingNotice || notified) {
    return (
      <Card>
        <CardContent className="space-y-2" role="status">
          <h2 ref={titleRef} tabIndex={-1} className="text-xl font-semibold outline-none">
            {t.pendingTitle}
          </h2>
          <p className="text-base">{t.pendingBody}</p>
        </CardContent>
      </Card>
    );
  }
  if (pix.options.length === 0) return null;

  async function generate(option: PixChargeOption): Promise<void> {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(option);
    setError(null);
    setCopyStatus("");
    // Rede caída: a action rejeita; o botão não pode ficar travado.
    const result = await createPixChargeAction(loanId, option).catch(() => null);
    busyRef.current = false;
    setBusy(null);
    if (result === null) {
      setError(t.errors.generic);
      return;
    }
    if (result.ok) setCharge(result.data);
    else if (result.alreadyNotified) goPending();
    else setError(result.message);
  }

  function goPending(): void {
    setCharge(null);
    setNotified(true);
    router.refresh();
  }

  async function copy(code: string): Promise<void> {
    const copied = await copyText(code);
    setCopyStatus(copied ? t.copied : t.copyFailed);
  }

  async function notify(chargeId: string): Promise<void> {
    // Trava toque duplo antes do estado atualizar (E18-F04).
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("notify");
    setError(null);
    // Rede caída: a action rejeita; o botão não pode ficar travado.
    const result = await notifyPixChargeAction(chargeId).catch(() => null);
    busyRef.current = false;
    setBusy(null);
    if (result === null) {
      setError(t.errors.generic);
      return;
    }
    if (result.ok || result.alreadyNotified) {
      goPending();
      return;
    }
    if (result.expired) setCharge(null);
    setError(result.message);
  }

  return (
    <Card>
      <CardContent className="space-y-4">
        <h2 className="text-xl font-semibold">{t.title}</h2>
        {error !== null && (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-base">
            {error}
          </p>
        )}
        {charge === null ? (
          <div className="space-y-3">
            <p className="text-base">{t.intro}</p>
            <ul className="space-y-3">
              {pix.options.map((item) => (
                <li key={item.option} className="space-y-2 rounded-md border p-3">
                  <p className="text-lg font-semibold">
                    {t.options[item.option]}: {formatReais(item.amountCents)}
                  </p>
                  <p className="text-sm text-muted-foreground">{t.installments(item.installmentNumbers)}</p>
                  <Button
                    type="button"
                    className="h-auto min-h-12 w-full whitespace-normal text-base"
                    disabled={busy !== null}
                    onClick={() => void generate(item.option)}
                  >
                    {busy === item.option ? t.generating : `${t.generate} (${t.options[item.option]})`}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-lg font-semibold">{t.generatedFor(formatReais(charge.amountCents))}</p>
            <div className="space-y-1">
              <p id="portal-pix-code-label" className="text-sm text-muted-foreground">
                {t.codeLabel}
              </p>
              <p
                ref={codeRef}
                tabIndex={0}
                aria-labelledby="portal-pix-code-label"
                className="rounded-md border bg-muted p-3 font-mono text-sm break-all select-all"
              >
                {charge.brCode}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-12 w-full text-base"
              onClick={() => void copy(charge.brCode)}
            >
              {copyStatus === t.copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
              {t.copy}
            </Button>
            <p aria-live="polite" className="min-h-6 text-base font-medium">
              {copyStatus}
            </p>
            <p className="text-base">{t.validUntilToday}</p>
            <p className="text-base">{t.balanceNote}</p>
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm text-muted-foreground">{t.paidHelp}</p>
              <Button
                type="button"
                className="h-12 w-full text-base"
                disabled={busy !== null}
                onClick={() => void notify(charge.id)}
              >
                {busy === "notify" ? t.paidSending : t.paidButton}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
