import type { ReactElement } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const VALUE_KEYS = ["value-a", "value-b", "value-c"] as const;
const ROW_KEYS = ["row-1", "row-2", "row-3", "row-4"] as const;

export default function PortalLoanLoading(): ReactElement {
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-9 w-64 max-w-full" />

      <div className="space-y-6 rounded-xl bg-primary-foreground p-6">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-7 w-56 max-w-full bg-accent/20" />
          <Skeleton className="h-6 w-20 rounded-full bg-accent/20" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-24 bg-accent/20" />
          <Skeleton className="h-10 w-48 max-w-full bg-accent/20" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-2 w-full bg-accent/20" />
          <Skeleton className="h-4 w-56 max-w-full bg-accent/20" />
        </div>
        <div className="grid gap-3 border-t border-accent/20 pt-6 sm:grid-cols-3">
          {VALUE_KEYS.map((key) => (
            <div key={key} className="flex justify-between gap-2 sm:flex-col">
              <Skeleton className="h-4 w-28 bg-accent/20" />
              <Skeleton className="h-5 w-24 bg-accent/20" />
            </div>
          ))}
        </div>
      </div>

      <Card>
        <CardContent className="flex items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-5 w-24" />
          </div>
          <Skeleton className="h-6 w-24" />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3">
          <Skeleton className="h-6 w-28" />
          {ROW_KEYS.map((key) => (
            <Skeleton key={key} className="h-10 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
