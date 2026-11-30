import { CheckCheckIcon, CircleAlertIcon, CircleCheckIcon, type LucideIcon } from "lucide-react";
import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import type { PortalSituation } from "@/lib/api/portal";
import { portalTexts } from "@/lib/portal-texts";
import { cn } from "@/lib/utils";

const variantBySituation = {
  CURRENT: "success",
  OVERDUE: "destructive",
  PAID_OFF: "secondary",
} as const satisfies Record<PortalSituation, "success" | "destructive" | "secondary">;

const iconBySituation = {
  CURRENT: CircleCheckIcon,
  OVERDUE: CircleAlertIcon,
  PAID_OFF: CheckCheckIcon,
} as const satisfies Record<PortalSituation, LucideIcon>;

/** Situação em texto, ícone e cor (nunca só cor). */
export function PortalSituationBadge({ situation }: { situation: PortalSituation }): ReactElement {
  const Icon = iconBySituation[situation];
  return (
    <Badge
      variant={variantBySituation[situation]}
      className={cn(
        "h-auto px-3 py-1 text-sm",
        // O destructive translúcido não tem contraste no painel escuro; fundo claro sólido resolve.
        situation === "OVERDUE" && "border-destructive bg-card",
      )}
    >
      <Icon aria-hidden="true" />
      {portalTexts.situation[situation]}
    </Badge>
  );
}
