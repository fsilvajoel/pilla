import type { ReactElement, ReactNode } from "react";
import { Progress } from "@/components/ui/progress";
import type { PortalSituation } from "@/lib/api/portal";
import { formatReais, paidPercent } from "@/lib/portal-format";
import { portalTexts } from "@/lib/portal-texts";
import { cn } from "@/lib/utils";
import { PortalSituationBadge } from "./portal-situation-badge";

interface Props {
  loanNumber: string;
  situation: PortalSituation;
  outstandingCents: number;
  /** Nível do título: `h1` no detalhe, `h2` em cada item da lista. */
  heading: "h1" | "h2";
  /** Desconto concedido na quitação (RF-24); só aparece quando positivo. */
  discountCents?: number;
  /** A lista não carrega pago e total; sem eles a barra não aparece. */
  progress?: { paidCents: number; totalCents: number };
  className?: string;
  children?: ReactNode;
}

/** Painel de saldo em destaque do contrato, usado na lista e no detalhe. */
export function PortalBalancePanel({
  loanNumber,
  situation,
  outstandingCents,
  heading: Heading,
  progress,
  discountCents = 0,
  className,
  children,
}: Props): ReactElement {
  const t = portalTexts.balance;
  return (
    <div className={cn("space-y-6 rounded-xl bg-primary-foreground p-6 text-card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading className="text-lg font-semibold">{portalTexts.list.contract(loanNumber)}</Heading>
        <PortalSituationBadge situation={situation} />
      </div>
      <div>
        <p className="text-sm text-accent">{t.outstanding}</p>
        <p className="text-4xl font-semibold tabular-nums">{formatReais(outstandingCents)}</p>
      </div>
      {progress && (
        <div className="space-y-2">
          <Progress
            value={paidPercent(progress.paidCents, progress.totalCents)}
            aria-label={t.progressLabel}
            className="h-2 bg-primary/20"
          />
          <p className="text-sm text-accent tabular-nums">
            {t.paidOfTotal(formatReais(progress.paidCents), formatReais(progress.totalCents))}
          </p>
        </div>
      )}
      {discountCents > 0 && (
        <p className="text-sm text-accent tabular-nums">{t.discountGranted(formatReais(discountCents))}</p>
      )}
      {children}
    </div>
  );
}
