import type { ReactElement } from "react";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const CARD_KEYS = ["card-a", "card-b"] as const;
const ROW_KEYS = ["row-a", "row-b"] as const;

export default function PortalLoading(): ReactElement {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-8 w-48" />
      {CARD_KEYS.map((cardKey) => (
        <Card key={cardKey} className="gap-0 py-0">
          <div className="space-y-4 bg-primary-foreground p-6">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-40 bg-accent/20" />
              <Skeleton className="h-6 w-20 rounded-full bg-accent/20" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-24 bg-accent/20" />
              <Skeleton className="h-10 w-48 max-w-full bg-accent/20" />
            </div>
          </div>
          <CardContent className="grid gap-4 py-6 sm:grid-cols-2">
            {ROW_KEYS.map((rowKey) => (
              <div key={rowKey} className="flex items-center gap-3">
                <Skeleton className="size-10 shrink-0 rounded-lg" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-28" />
                </div>
              </div>
            ))}
          </CardContent>
          <CardFooter className="sm:justify-end">
            <Skeleton className="h-12 w-full sm:w-40" />
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
