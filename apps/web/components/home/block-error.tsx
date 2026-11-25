import type { ReactElement } from "react";
import { Card, CardContent } from "@/components/ui/card";

/** Erro isolado de um bloco da tela inicial (E17 D6): o resto da tela segue carregado. */
export function BlockError({ what }: { readonly what: string }): ReactElement {
  return (
    <Card size="sm">
      <CardContent role="alert" className="text-sm text-destructive">
        Não foi possível carregar {what}. Atualize a página para tentar de novo.
      </CardContent>
    </Card>
  );
}
