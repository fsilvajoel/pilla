import { CircleAlertIcon } from "lucide-react";
import type { ReactElement } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { portalTexts } from "@/lib/portal-texts";

/** Aviso de Pix bloqueado por atraso, na lista e no detalhe. */
export function PortalPixBlocked(): ReactElement {
  return (
    <Alert role="status" className="border-destructive/40 bg-destructive/10 text-foreground">
      <CircleAlertIcon aria-hidden="true" />
      <AlertDescription className="text-base text-current">{portalTexts.detail.pix.blocked}</AlertDescription>
    </Alert>
  );
}
