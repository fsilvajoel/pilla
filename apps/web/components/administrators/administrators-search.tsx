import { SearchIcon } from "lucide-react";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Formulário GET: escreve ?search= e ?active= (RF-82). */
export function AdministratorsSearch({ search, active }: { search: string; active: string }): ReactElement {
  return (
    <form action="/administradores" method="get" role="search" className="flex w-full max-w-xl flex-wrap gap-2">
      <Input
        type="search"
        name="search"
        defaultValue={search}
        placeholder="Buscar por login"
        aria-label="Buscar por login"
        className="min-w-48 flex-1"
      />
      {/* Valor vazio é ignorado pela página: equivale a "Todos". */}
      <select
        name="active"
        defaultValue={active}
        aria-label="Estado"
        className="h-9 rounded-md border border-input bg-background px-3 text-sm"
      >
        <option value="">Todos</option>
        <option value="true">Ativos</option>
        <option value="false">Inativos</option>
      </select>
      <Button type="submit" variant="outline">
        <SearchIcon aria-hidden="true" />
        Buscar
      </Button>
    </form>
  );
}
