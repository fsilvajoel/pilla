// Textos pt-BR da busca global (E17 D3).

/** Mostrado quando a pessoa não tem CPF (importadas) ou o nome da pessoa do contrato não é achado. */
export const SEARCH_EMPTY_VALUE = "—";

/** Nunca o CPF inteiro: só os 3 últimos dígitos. */
export function personDetail(cpfLast3: string | null): string {
  return cpfLast3 === null ? SEARCH_EMPTY_VALUE : `CPF final ${cpfLast3}`;
}

const LOAN_STATUS_LABELS = new Map<string, string>([
  ["DRAFT", "Rascunho"],
  ["ACTIVE", "Ativo"],
  ["PAID_OFF", "Quitado"],
  ["RENEWED", "Renovado"],
  ["RENEGOTIATED", "Renegociado"],
  ["WRITTEN_OFF", "Baixado como perda"],
  ["CANCELLED", "Cancelado"],
]);

export function loanDetail(personName: string | undefined, status: string): string {
  return `${personName ?? SEARCH_EMPTY_VALUE} · ${LOAN_STATUS_LABELS.get(status) ?? status}`;
}
