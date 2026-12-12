"use client";

import { CheckIcon, ClockIcon, CopyIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPixChargeAction, notifyPixChargeAction } from "@/app/(portal)/portal/contratos/[id]/pix-actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { PixChargeOption, PixChargeResponse, PortalPixOptionsResponse } from "@/lib/api/portal";
import { parseReais } from "@pilla/finance";
import { copyText } from "@/lib/copy-text";
import { formatReais } from "@/lib/portal-format";
import { portalTexts } from "@/lib/portal-texts";
import { cn } from "@/lib/utils";
import { PortalPixBlocked } from "./portal-pix-blocked";

interface Props {
  loanId: string;
  pix: PortalPixOptionsResponse;
  /** Lista de contratos: só a próxima parcela, e um toque gera o código e tenta copiar (RF-65, ADR-0020). */
  quick?: boolean;
  /** Atraso em algum contrato: não gera Pix; "em conferência" e o código já gerado na tela continuam. */
  blocked: boolean;
}

/** Na página do contrato o bloco é um cartão próprio; na lista ele já está dentro do cartão do contrato. */
function Frame({ quick, status, children }: { quick: boolean; status?: boolean; children: ReactNode }): ReactElement {
  const role = status === true ? "status" : undefined;
  if (quick) {
    return (
      <div className="space-y-3" role={role}>
        {children}
      </div>
    );
  }
  return (
    <Card>
      <CardContent className="space-y-4" role={role}>
        {children}
      </CardContent>
    </Card>
  );
}

/** Pagamento com Pix no portal (ADR-0018, RF-65, RF-66). A chave só aparece dentro do copia e cola (E18 D8). */
export function PortalPix({ loanId, pix, quick = false, blocked }: Props): ReactElement | null {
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
  const codeLabelId = useId();
  const next = pix.options.find((item) => item.option === "NEXT_INSTALLMENT");
  const [prepayText, setPrepayText] = useState("");

  // Depois de gerar, o foco vai para o código; ao trocar para "em conferência", para o título.
  useEffect(() => {
    if (charge !== null) codeRef.current?.focus();
  }, [charge]);
  useEffect(() => {
    if (notified) titleRef.current?.focus();
  }, [notified]);

  if (pix.pendingNotice || notified) {
    const title = (
      <h2
        ref={titleRef}
        tabIndex={-1}
        data-slot={quick ? "alert-title" : undefined}
        className={cn("text-xl font-semibold outline-none", quick && "group-has-[>svg]/alert:col-start-2")}
      >
        {t.pendingTitle}
      </h2>
    );
    if (quick) {
      return (
        <Alert role="status" className="bg-warning text-warning-foreground">
          <ClockIcon aria-hidden="true" />
          {title}
          <AlertDescription className="text-base text-current">{t.pendingBody}</AlertDescription>
        </Alert>
      );
    }
    const steps = [
      { key: "received", label: t.pendingSteps.received, state: "done" },
      { key: "review", label: t.pendingSteps.review, state: "current" },
      { key: "balance", label: t.pendingSteps.balance, state: "todo" },
    ] as const;
    return (
      <Frame quick={false} status>
        {title}
        <p className="text-base">{t.pendingBody}</p>
        <ol className="space-y-3">
          {steps.map((step) => (
            <li
              key={step.key}
              aria-current={step.state === "current" ? "step" : undefined}
              className="flex items-center gap-3 text-base"
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full",
                  step.state === "done" && "bg-success text-success-foreground",
                  step.state === "current" && "bg-warning text-warning-foreground",
                  step.state === "todo" && "border-2 border-border",
                )}
              >
                {step.state === "done" && <CheckIcon className="size-4" aria-hidden="true" />}
                {step.state === "current" && <ClockIcon className="size-4" aria-hidden="true" />}
              </span>
              <span className={cn(step.state === "current" && "font-bold")}>{step.label}</span>
            </li>
          ))}
        </ol>
      </Frame>
    );
  }
  if (next === undefined && (quick || pix.prepayment === null)) return null;
  if (blocked && charge === null) {
    // Na lista o aviso é um só, no topo da página.
    if (quick) return null;
    return (
      <Frame quick={false}>
        <h2 className="text-xl font-semibold">{t.title}</h2>
        <PortalPixBlocked />
      </Frame>
    );
  }

  /** Reforço: o valor digitado precisa caber na faixa que o servidor mandou; o servidor valida de novo. */
  function prepaymentCents(): number | null {
    if (pix.prepayment === null) return null;
    try {
      const value = Number(parseReais(prepayText));
      return value >= pix.prepayment.minCents && value <= pix.prepayment.maxCents ? value : null;
    } catch {
      return null;
    }
  }

  async function generate(option: PixChargeOption, amountCents?: number): Promise<void> {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(option);
    setError(null);
    setCopyStatus("");
    // Rede caída: a action rejeita; o botão não pode ficar travado.
    const result = await createPixChargeAction(loanId, option, amountCents).catch(() => null);
    busyRef.current = false;
    setBusy(null);
    if (result === null) {
      setError(t.errors.generic);
      return;
    }
    if (!result.ok) {
      fail(result);
      return;
    }
    setCharge(result.data);
    // Depois da chamada ao servidor o navegador pode recusar a cópia (Safari, rede sem TLS): o botão cobre isso.
    if (quick) await copy(result.data.brCode, t.copyBlocked);
  }

  /** Aviso que o servidor já tem: quem decide se está "em conferência" é o `pendingNotice` relido (DEF-022). */
  function fail(result: { alreadyNotified: boolean; expired: boolean; message: string }): void {
    if (result.alreadyNotified || result.expired) setCharge(null);
    setError(result.message);
    if (result.alreadyNotified) router.refresh();
  }

  async function copy(code: string, failure: string): Promise<void> {
    const copied = await copyText(code);
    setCopyStatus(copied ? t.copied : failure);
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
    if (!result.ok) {
      fail(result);
      return;
    }
    setCharge(null);
    setNotified(true);
    router.refresh();
  }

  return (
    <Frame quick={quick}>
      {!quick && <h2 className="text-xl font-semibold">{t.title}</h2>}
      {error !== null && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-base">
          {error}
        </p>
      )}
      {charge === null && quick && next !== undefined && (
        <div className="space-y-3">
          <p className="text-lg font-semibold">{portalTexts.list.nextAmount(formatReais(next.amountCents))}</p>
          <Button
            type="button"
            className="h-auto min-h-12 w-full whitespace-normal text-base"
            disabled={busy !== null}
            onClick={() => void generate(next.option)}
          >
            <CopyIcon aria-hidden="true" />
            {busy === next.option ? t.generating : t.copyNext}
          </Button>
        </div>
      )}
      {charge === null && !quick && (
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
          {pix.prepayment !== null && (
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-lg font-semibold">{t.prepayment.title}</p>
              <p className="text-sm text-muted-foreground">
                {t.prepayment.help(formatReais(pix.prepayment.minCents), formatReais(pix.prepayment.maxCents))}
              </p>
              <label htmlFor="prepayment-amount" className="text-sm font-medium">
                {t.prepayment.label}
              </label>
              <input
                id="prepayment-amount"
                inputMode="decimal"
                value={prepayText}
                onChange={(event) => {
                  setPrepayText(event.target.value);
                }}
                className="h-12 w-full rounded-md border bg-transparent px-3 text-base"
              />
              <Button
                type="button"
                className="h-auto min-h-12 w-full whitespace-normal text-base"
                disabled={busy !== null}
                onClick={() => {
                  const amount = prepaymentCents();
                  if (amount === null) setError(t.prepayment.invalid);
                  else void generate("PREPAYMENT", amount);
                }}
              >
                {busy === "PREPAYMENT" ? t.generating : t.prepayment.button}
              </Button>
            </div>
          )}
        </div>
      )}
      {charge !== null && (
        <div className="space-y-4">
          <p className="text-lg font-semibold">{t.generatedFor(formatReais(charge.amountCents))}</p>
          <div className="space-y-1">
            <p id={codeLabelId} className="text-sm text-muted-foreground">
              {t.codeLabel}
            </p>
            <p
              ref={codeRef}
              tabIndex={0}
              aria-labelledby={codeLabelId}
              className="rounded-md border bg-muted p-3 font-mono text-sm break-all select-all"
            >
              {charge.brCode}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-12 w-full text-base"
            onClick={() => void copy(charge.brCode, t.copyFailed)}
          >
            {copyStatus === t.copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            {t.copy}
          </Button>
          {!quick && (
            <div className="space-y-2">
              <p className="text-base font-medium">{t.qrTitle}</p>
              <p className="text-sm text-muted-foreground">{t.qrHelp}</p>
              {/* Desenhado aqui no navegador a partir do código; nada sai para terceiros (E18 D8). Fundo branco fixo para o leitor. */}
              <QRCodeSVG
                value={charge.brCode}
                level="M"
                marginSize={4}
                bgColor="#ffffff"
                fgColor="#000000"
                size={224}
                role="img"
                aria-label={t.qrLabel}
                className="h-auto w-full max-w-56"
              />
            </div>
          )}
        </div>
      )}
      {/* Fica sempre na página para o leitor de tela anunciar a mudança. */}
      <p aria-live="polite" className={charge === null ? "sr-only" : "min-h-6 text-base font-medium"}>
        {charge === null ? "" : copyStatus}
      </p>
      {charge !== null && (
        <div className="space-y-4">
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
    </Frame>
  );
}
