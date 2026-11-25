"use client";

import { useEffect, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { SearchIcon } from "lucide-react";
import type { SearchResult } from "@pilla/schemas";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { searchAction } from "@/app/(admin)/search/actions";
import {
  canSearch,
  emptyMessage,
  groupResults,
  normalizeQuery,
  resultHref,
  SEARCH_DEBOUNCE_MS,
  shouldCaptureSlash,
} from "@/lib/global-search";

interface Settled {
  readonly query: string;
  readonly ok: boolean;
  readonly results: readonly SearchResult[];
}

/** Busca global do header (E17-F06): paleta com `/`, espera de 250 ms, Pessoas e Contratos. */
export function GlobalSearch(): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const [settled, setSettled] = useState<Settled | null>(null);
  const [, startNavigation] = useTransition();

  const query = normalizeQuery(raw);
  const searchable = canSearch(raw);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        !shouldCaptureSlash({
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          target,
        })
      ) {
        return;
      }
      event.preventDefault();
      setOpen(true);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!open || !searchable) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchAction(query).then((result) => {
        if (cancelled) return;
        setSettled({ query, ok: result.ok, results: result.ok ? result.results : [] });
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, searchable, query]);

  function onOpenChange(next: boolean): void {
    setOpen(next);
    if (!next) {
      setRaw("");
      setSettled(null);
    }
  }

  function openResult(result: SearchResult): void {
    onOpenChange(false);
    startNavigation(() => {
      router.push(resultHref(result));
    });
  }

  const current = searchable && settled?.query === query ? settled : null;
  const groups = groupResults(current?.results ?? []);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="hidden w-72 justify-start gap-2 font-normal text-muted-foreground md:flex"
        onClick={() => {
          setOpen(true);
        }}
      >
        <SearchIcon className="size-4" aria-hidden />
        <span className="flex-1 text-left">Buscar pessoa, CPF ou contrato…</span>
        <kbd className="rounded border px-1.5 text-xs">/</kbd>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="md:hidden"
        aria-label="Buscar pessoa, CPF ou contrato"
        onClick={() => {
          setOpen(true);
        }}
      >
        <SearchIcon className="size-5" aria-hidden />
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Busca"
        description="Busque pessoa, CPF ou contrato"
        className="max-md:top-0 max-md:left-0 max-md:h-dvh max-md:w-screen max-md:max-w-none max-md:translate-x-0 max-md:rounded-none!"
      >
        <Command shouldFilter={false}>
          <CommandInput value={raw} onValueChange={setRaw} placeholder="Buscar pessoa, CPF ou contrato…" />
          <CommandList className="max-md:max-h-none">
            {searchable && current === null && (
              <p className="p-4 text-center text-sm text-muted-foreground">Buscando…</p>
            )}
            {current !== null && !current.ok && (
              <p className="p-4 text-center text-sm text-destructive">Não foi possível buscar agora.</p>
            )}
            {current?.ok === true && current.results.length === 0 && <CommandEmpty>{emptyMessage(raw)}</CommandEmpty>}
            {groups.people.length > 0 && (
              <CommandGroup heading="Pessoas">
                {groups.people.map((result) => (
                  <ResultItem key={result.id} result={result} onOpen={openResult} />
                ))}
              </CommandGroup>
            )}
            {groups.loans.length > 0 && (
              <CommandGroup heading="Contratos">
                {groups.loans.map((result) => (
                  <ResultItem key={result.id} result={result} onOpen={openResult} />
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

function ResultItem({
  result,
  onOpen,
}: {
  result: SearchResult;
  onOpen: (result: SearchResult) => void;
}): ReactElement {
  return (
    <CommandItem
      value={`${result.kind}-${result.id}`}
      onSelect={() => {
        onOpen(result);
      }}
    >
      <span className="font-medium">{result.label}</span>
      <span className="ml-2 text-xs text-muted-foreground">{result.detail}</span>
    </CommandItem>
  );
}
