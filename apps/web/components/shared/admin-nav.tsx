"use client";

import type { ReactElement } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Calculator,
  FileText,
  Landmark,
  LayoutDashboard,
  ScrollText,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import { usePathname } from "next/navigation";
import {
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuBadge,
  SidebarMenuButton,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

type NavItem = { readonly label: string; readonly href: string; readonly icon: LucideIcon };

export const ADMIN_NAV_ITEMS: readonly NavItem[] = [
  { label: "Início", href: "/", icon: LayoutDashboard },
  { label: "Alertas", href: "/alertas", icon: Bell },
  { label: "Pessoas", href: "/pessoas", icon: Users },
  { label: "Empréstimos", href: "/emprestimos", icon: FileText },
  { label: "Pagamentos", href: "/pagamentos", icon: Wallet },
  { label: "Caixa", href: "/caixa", icon: Landmark },
];

export const ADMIN_TOOL_ITEMS: readonly NavItem[] = [
  { label: "Simular", href: "/emprestimos/simular", icon: Calculator },
  { label: "Configurações", href: "/configuracoes", icon: Settings },
  { label: "Administradores", href: "/administradores", icon: Users },
  { label: "[Cliente] Meus empréstimos", href: "/portal", icon: ScrollText },
];

/** Contadores do menu (RF-50): parcelas atrasadas em Alertas e pagamentos a conferir em Pagamentos. */
export type NavCounts = { readonly overdue: number; readonly pendingReview: number };

const ALL_ITEMS: readonly NavItem[] = [...ADMIN_NAV_ITEMS, ...ADMIN_TOOL_ITEMS];

/** Rota ativa = a de href mais específico que casa com o caminho (Simular vence Empréstimos; Início só em "/"). */
export function activeHref(pathname: string): string | undefined {
  const matches = ALL_ITEMS.map((item) => item.href).filter((href) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"),
  );
  return matches.sort((a, b) => b.length - a.length)[0];
}

export function AdminNav({ counts }: { readonly counts?: NavCounts | null }): ReactElement {
  const pathname = usePathname();
  const active = activeHref(pathname);

  const badgeFor = (href: string): { count: number; className: string } | null => {
    if (!counts) return null;
    if (href === "/alertas" && counts.overdue > 0)
      return { count: counts.overdue, className: "bg-destructive text-background" };
    if (href === "/pagamentos" && counts.pendingReview > 0) {
      return { count: counts.pendingReview, className: "bg-warning text-warning-foreground" };
    }
    return null;
  };

  const renderItem = (item: NavItem): ReactElement => {
    const badge = badgeFor(item.href);
    return (
      <SidebarMenuItem key={item.href}>
        <SidebarMenuButton asChild aria-current={active === item.href ? "page" : undefined}>
          <a href={item.href}>
            <item.icon aria-hidden="true" />
            {item.label}
          </a>
        </SidebarMenuButton>
        {badge && (
          <SidebarMenuBadge className={cn("right-2", badge.className)}>
            <span aria-hidden="true">{String(badge.count)}</span>
            <span className="sr-only">{String(badge.count)} pendentes</span>
          </SidebarMenuBadge>
        )}
      </SidebarMenuItem>
    );
  };

  return (
    // Sem <Sidebar> próprio: já está dentro do <Sidebar> da casca (admin-shell). Um segundo aninhado cobria o cabeçalho com o nome e o ícone no celular.
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>{ADMIN_NAV_ITEMS.map(renderItem)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupLabel>Ferramentas</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>{ADMIN_TOOL_ITEMS.map(renderItem)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
  );
}
