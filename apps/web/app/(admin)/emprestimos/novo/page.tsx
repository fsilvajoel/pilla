import { idSchema, type PersonSummary } from "@pilla/schemas";
import type { ReactElement } from "react";
import { NewLoanForm } from "@/components/loans/new-loan-form";
import { PageHeader } from "@/components/shared/page-header";
import { getPerson, listPeople } from "@/lib/api/people";
import { ApiProblem } from "@/lib/api/problem";
import { getDefaultTerms } from "@/lib/api/settings";
import { searchPeopleAction } from "../../pessoas/actions";
import { createLoanAction } from "../actions";

/** Parâmetros padrão e pessoas vêm da API: nunca pré-renderizar no build. */
export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Busca por id porque a pessoa pode estar fora das 100 carregadas; id inválido ou inativa não pré-seleciona. */
async function findInitialPerson(raw: string | string[] | undefined): Promise<PersonSummary | null> {
  const id = idSchema.safeParse(raw);
  if (!id.success) return null;
  try {
    const { fullName, cpf, phone, active } = await getPerson(id.data);
    return active ? { id: id.data, fullName, cpf, phone, active } : null;
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 404) return null;
    throw error;
  }
}

export default async function NovoContratoPage({ searchParams }: PageProps): Promise<ReactElement> {
  const { personId } = await searchParams;
  const [defaults, { items }, initialPerson] = await Promise.all([
    getDefaultTerms(),
    listPeople({ limit: 100 }),
    findInitialPerson(personId),
  ]);
  const people = items.filter((person) => person.active);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Novo contrato" />
      <NewLoanForm
        people={people}
        initialPerson={initialPerson}
        defaults={defaults}
        onCreate={createLoanAction}
        onSearch={searchPeopleAction}
      />
    </div>
  );
}
