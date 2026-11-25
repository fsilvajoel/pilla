import type { ReactElement } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export type PlaceholderCardProps = { readonly title: string; readonly rows: number };

/** Espaço reservado: o gráfico de 14 dias e a saúde da carteira entram na E17-F05. */
export function PlaceholderCard({ title, rows }: PlaceholderCardProps): ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div aria-hidden="true" className="flex flex-col gap-3">
          {Array.from({ length: rows }, (_, index) => (
            <Skeleton key={index} className="h-6 w-full" />
          ))}
        </div>
        <p className="text-sm text-muted-foreground">Disponível em breve.</p>
      </CardContent>
    </Card>
  );
}
