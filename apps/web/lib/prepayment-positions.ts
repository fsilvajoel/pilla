/**
 * Posições dos reforços programados no formulário (PRD-005 RF-201, RFC-009 §3.6): conversão de "a cada N meses"
 * para a lista de posições e leitura/validação da lista digitada em "Meses específicos". Só lógica pura.
 */

/** Resultado da leitura da lista digitada: posições ordenadas ou a mensagem em pt-BR. */
export type PositionsParse =
  { readonly ok: true; readonly positions: readonly number[] } | { readonly ok: false; readonly message: string };

const WHOLE_NUMBER = /^\d+$/;

/** "A cada N meses" vira `[N, 2N, ...]` até `installmentCount` (a mesma regra do motor). Vazio se N ou o prazo forem inválidos. */
export function positionsFromEvery(every: number, installmentCount: number): readonly number[] {
  if (!Number.isInteger(every) || !Number.isInteger(installmentCount) || every < 1 || installmentCount < 1) return [];
  const positions: number[] = [];
  for (let position = every; position <= installmentCount; position += every) positions.push(position);
  return positions;
}

/**
 * Lê a lista "2, 4, 6" (separada por vírgula, ponto e vírgula ou espaço). Recusa vazio, texto que não é número
 * inteiro, posição fora de 1..`installmentCount` e repetição. Sem `installmentCount` válido, só confere o formato.
 */
export function parsePositionsText(text: string, installmentCount: number | null): PositionsParse {
  const parts = text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  if (parts.length === 0) return { ok: false, message: "Informe ao menos um mês de reforço, como 2, 4, 6." };
  if (!parts.every((part) => WHOLE_NUMBER.test(part))) {
    return { ok: false, message: "Use somente números inteiros separados por vírgula, como 2, 4, 6." };
  }
  const positions = parts.map(Number);
  if (new Set(positions).size !== positions.length) {
    return { ok: false, message: "Há meses repetidos na lista de reforços." };
  }
  if (positions.some((position) => position < 1 || (installmentCount !== null && position > installmentCount))) {
    return {
      ok: false,
      message:
        installmentCount === null
          ? "Cada mês de reforço deve ser maior que zero."
          : `Cada mês de reforço deve estar entre 1 e ${String(installmentCount)}.`,
    };
  }
  return { ok: true, positions: [...positions].sort((a, b) => a - b) };
}

/** Regra do campo "Meses específicos" no formato do `validate` do react-hook-form. */
export function validatePositionsText(text: string, installmentCountText: string): true | string {
  const trimmed = installmentCountText.trim();
  const count = WHOLE_NUMBER.test(trimmed) && Number(trimmed) >= 1 ? Number(trimmed) : null;
  const parsed = parsePositionsText(text, count);
  return parsed.ok ? true : parsed.message;
}

/** Regra do campo "A cada N meses": inteiro de 1 até o nº de parcelas (para haver ao menos um reforço). */
export function validateEveryPeriods(text: string, installmentCountText: string): true | string {
  const trimmed = text.trim();
  if (!WHOLE_NUMBER.test(trimmed) || Number(trimmed) < 1) return "Informe um número inteiro a partir de 1.";
  const countText = installmentCountText.trim();
  if (WHOLE_NUMBER.test(countText) && Number(trimmed) > Number(countText)) {
    return "A periodicidade do reforço não pode passar do número de parcelas.";
  }
  return true;
}
