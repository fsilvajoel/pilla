import { ApiProblem } from "@/lib/api/problem";

/** Resultado de um bloco da tela inicial: cada bloco carrega e falha sozinho (E17 D6). */
export type Loaded<T> = { readonly ok: true; readonly data: T } | { readonly ok: false };

/**
 * Converte falha da API ou de rede em `{ ok: false }` para o bloco mostrar o erro só nele.
 * Outros erros (ex.: o redirecionamento para o login) seguem subindo.
 */
export async function settle<T>(promise: Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await promise };
  } catch (error) {
    if (error instanceof ApiProblem || error instanceof TypeError) return { ok: false };
    throw error;
  }
}

const BRASILIA = "America/Sao_Paulo";

const hourFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: BRASILIA, hour: "numeric", hourCycle: "h23" });
const clockFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: BRASILIA, hour: "2-digit", minute: "2-digit" });
const longDateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BRASILIA,
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const shortDateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BRASILIA,
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
});

/** "Bom dia", "Boa tarde" ou "Boa noite" pela hora de Brasília. */
export function greeting(now: Date): string {
  const hour = Number(hourFormat.format(now));
  if (hour < 5) return "Boa noite";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "Terça, 24/11/2026" (dia da semana sem "-feira"). */
export function formatLongDate(now: Date): string {
  const [weekday = "", rest = ""] = longDateFormat.format(now).split(", ");
  return `${capitalize(weekday.replace("-feira", ""))}, ${rest}`;
}

/** Horário de Brasília, "08:12". */
export function formatClock(now: Date): string {
  return clockFormat.format(now);
}

/** "domingo, 29/11" para um dia ISO (AAAA-MM-DD). */
export function formatWeekdayDate(isoDate: string): string {
  return shortDateFormat.format(new Date(`${isoDate}T12:00:00-03:00`)).replace("-feira", "");
}
