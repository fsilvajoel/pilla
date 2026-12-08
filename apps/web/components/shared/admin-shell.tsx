import type { ReactElement, ReactNode } from "react";
import {
  SidebarProvider,
  Sidebar,
  SidebarTrigger,
  SidebarRail,
  SidebarInset,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { PillaLogo } from "./pilla-logo";
import { AdminNav, type NavCounts } from "./admin-nav";
import { GlobalSearch } from "./global-search";
import { LogoutButton } from "./logout-button";

export type AdminShellProps = { username: string; counts?: NavCounts | null; children: ReactNode };

export function AdminShell({ username, counts, children }: AdminShellProps): ReactElement {
  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader>
          <div className="flex h-16 items-center gap-2 px-4">
            <PillaLogo size={28} />
            <span className="font-semibold text-lg">pilla</span>
          </div>
        </SidebarHeader>
        <SidebarContent>
          <AdminNav counts={counts ?? null} />
        </SidebarContent>
        <SidebarFooter>
          <SidebarRail />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-16 items-center gap-4 border-b px-4">
          <SidebarTrigger className="-ml-4" />
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-3">
            <span className="text-sm text-muted-foreground">{username}</span>
            <LogoutButton />
          </div>
        </header>
        <main className="flex-1 p-4">{children}</main>
        <Toaster theme="light" />
      </SidebarInset>
    </SidebarProvider>
  );
}
