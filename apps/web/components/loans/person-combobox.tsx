"use client";

import { useEffect, useState, useTransition, type ReactElement } from "react";
import type { PersonSummary } from "@pilla/schemas";
import { formatCpf } from "@/components/people/format";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { filterPeople, mergePeople } from "@/lib/person-filter";

export type PersonComboboxProps = {
  /** pessoas já carregadas na tela; filtradas na hora enquanto o ADMIN digita */
  readonly people: readonly PersonSummary[];
  readonly selected: PersonSummary | null;
  readonly onSelect: (person: PersonSummary | null) => void;
  /** busca no servidor por nome ou CPF (pessoas fora da lista carregada) */
  readonly search: (term: string) => Promise<readonly PersonSummary[]>;
  readonly error?: string;
};

const MAX_OPTIONS = 8;

/** Cliente do contrato (DEF-014): campo de busca digitável (nome ou CPF) com lista de resultados tocável. */
export function PersonCombobox({ people, selected, onSelect, search, error }: PersonComboboxProps): ReactElement {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<readonly PersonSummary[]>([]);
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (term.trim().length < 2) return;
    let current = true;
    startTransition(async () => {
      const found = await search(term);
      if (current) setRemote(found.filter((person) => person.active));
    });
    return () => {
      current = false;
    };
  }, [term, search]);

  if (selected) {
    return (
      <div className="space-y-1.5">
        <Label>Cliente</Label>
        <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
          <span>
            {selected.fullName} <span className="text-muted-foreground">{formatCpf(selected.cpf)}</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onSelect(null);
              setTerm("");
            }}
          >
            Trocar
          </Button>
        </div>
      </div>
    );
  }

  const options = mergePeople(filterPeople(people, term), term.trim().length < 2 ? [] : remote).slice(0, MAX_OPTIONS);

  return (
    <div className="space-y-1.5">
      <FormField id="personId" label="Cliente" {...(error === undefined ? {} : { error })}>
        <Input
          type="search"
          autoComplete="off"
          value={term}
          placeholder="Digite o nome ou CPF"
          role="combobox"
          aria-expanded={open}
          aria-controls="person-options"
          onFocus={() => {
            setOpen(true);
          }}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
          }}
        />
      </FormField>
      {open && (
        <ul id="person-options" role="listbox" aria-label="Clientes" className="divide-y rounded-lg border">
          {options.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Ninguém encontrado.</li>}
          {options.map((person) => (
            <li key={person.id} role="option" aria-selected={false}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                onClick={() => {
                  onSelect(person);
                  setOpen(false);
                  setTerm("");
                }}
              >
                <span>{person.fullName}</span>
                <span className="text-muted-foreground">{formatCpf(person.cpf)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
