import type { PersonSummary } from "@pilla/schemas";

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * Filtra pessoas pelo que o ADMIN digita (DEF-014): nome sem acento e sem diferença de maiúscula, ou CPF só
 * pelos dígitos. Texto vazio devolve todas. Mantém a ordem recebida.
 */
export function filterPeople(people: readonly PersonSummary[], term: string): readonly PersonSummary[] {
  const text = fold(term);
  if (text === "") return people;
  const digits = term.replace(/\D/g, "");
  return people.filter(
    (person) => fold(person.fullName).includes(text) || (digits !== "" && (person.cpf ?? "").includes(digits)),
  );
}

/** Junta duas listas de pessoas sem repetir o mesmo `id`, na ordem em que aparecem. */
export function mergePeople(
  first: readonly PersonSummary[],
  second: readonly PersonSummary[],
): readonly PersonSummary[] {
  const seen = new Set<string>();
  return [...first, ...second].filter((person) => {
    if (seen.has(person.id)) return false;
    seen.add(person.id);
    return true;
  });
}
