"use client";

import type { ReactElement } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";

export type EmprestimosErrorProps = {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
};

export default function EmprestimosError({ error, reset }: EmprestimosErrorProps): ReactElement {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Empréstimos" />
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-destructive">Não foi possível carregar os empréstimos. Tente de novo em instantes.</p>
        {error.digest !== undefined ? <p className="text-sm text-muted-foreground">Código: {error.digest}</p> : null}
        <Button variant="outline" onClick={reset}>
          Tentar de novo
        </Button>
      </div>
    </div>
  );
}
