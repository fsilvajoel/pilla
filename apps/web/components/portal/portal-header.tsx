import { BanknoteIcon, LogOutIcon } from "lucide-react";
import type { ReactElement } from "react";
import { signOutAction } from "@/app/(portal)/portal/actions";
import { Button } from "@/components/ui/button";
import { portalTexts } from "@/lib/portal-texts";

export function PortalHeader({ signedIn }: { signedIn: boolean }): ReactElement {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-8.5 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <BanknoteIcon className="size-5" aria-hidden="true" />
          </div>
          <span className="truncate text-lg font-semibold">{portalTexts.appName}</span>
        </div>
        {signedIn && (
          <form action={signOutAction}>
            <Button type="submit" variant="outline">
              <LogOutIcon aria-hidden="true" data-icon="inline-start" />
              {portalTexts.signOut}
            </Button>
          </form>
        )}
      </div>
    </header>
  );
}
