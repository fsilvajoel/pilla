import { CirclePlus } from "lucide-react";
import Link from "next/link";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { formatClock, formatLongDate, greeting } from "./home-data";

export type HomeHeaderProps = { readonly now: Date; readonly username: string | null };

/** Saudação, data em Brasília e atalhos (E17-F04). Só "Registrar pagamento" aparece no celular. */
export function HomeHeader({ now, username }: HomeHeaderProps): ReactElement {
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:gap-6 lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">
          {greeting(now)}
          {username === null ? "" : `, ${username}`}
        </h1>
        <p className="text-muted-foreground">
          {formatLongDate(now)} · hoje em Brasília · atualizado às {formatClock(now)}
        </p>
      </div>
      <nav aria-label="Atalhos" className="flex shrink-0 flex-wrap gap-2 lg:flex-nowrap">
        <Button variant="outline" asChild className="hidden sm:inline-flex">
          <Link href="/caixa">
            <CirclePlus aria-hidden="true" /> Aporte / retirada
          </Link>
        </Button>
        <Button variant="outline" asChild className="hidden sm:inline-flex">
          <Link href="/pessoas/nova">
            <CirclePlus aria-hidden="true" /> Pessoa
          </Link>
        </Button>
        <Button variant="outline" asChild className="hidden sm:inline-flex">
          <Link href="/emprestimos/novo">
            <CirclePlus aria-hidden="true" /> Empréstimo
          </Link>
        </Button>
        <Button asChild>
          <Link href="/emprestimos">
            <CirclePlus aria-hidden="true" /> Registrar pagamento
          </Link>
        </Button>
      </nav>
    </header>
  );
}
