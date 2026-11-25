import { isoDate, type IsoDate } from "@pilla/finance";

/** Dias de calendário somados a hoje no atalho "D+30" do 1º vencimento (DEF-020). */
export const FIRST_DUE_OFFSET_DAYS = 30;

const DAY_MS = 86_400_000;

/** Feriados nacionais fixos, "MM-DD": Confraternização, Tiradentes, Trabalho, Independência, Aparecida, Finados, República, Consciência Negra, Natal. */
const FIXED_HOLIDAYS: ReadonlySet<string> = new Set([
  "01-01",
  "04-21",
  "05-01",
  "09-07",
  "10-12",
  "11-02",
  "11-15",
  "11-20",
  "12-25",
]);

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function utcMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day);
}

function formatMs(ms: number): IsoDate {
  const date = new Date(ms);
  return isoDate(`${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`);
}

function parseIso(date: IsoDate): { readonly year: number; readonly month: number; readonly day: number } {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new RangeError(`Data inválida: ${date}`);
  }
  return { year, month, day };
}

/** Domingo de Páscoa (algoritmo gregoriano anônimo de Meeus/Jones/Butcher), em ms UTC à meia-noite. */
function easterMs(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utcMs(year, month, day);
}

/** Feriados móveis do ano (Carnaval seg e ter, Sexta-feira Santa, Corpus Christi), em ISO. */
function movableHolidays(year: number): readonly IsoDate[] {
  const easter = easterMs(year);
  return [-48, -47, -2, 60].map((offset) => formatMs(easter + offset * DAY_MS));
}

/** Verdadeiro se a data é feriado nacional (fixo ou móvel pela Páscoa). Sem serviço externo. */
export function isNationalHoliday(date: IsoDate): boolean {
  const { year, month, day } = parseIso(date);
  return FIXED_HOLIDAYS.has(`${pad(month)}-${pad(day)}`) || movableHolidays(year).includes(date);
}

/** Dia útil: nem sábado, nem domingo, nem feriado nacional. */
export function isBusinessDay(date: IsoDate): boolean {
  const { year, month, day } = parseIso(date);
  const weekday = new Date(utcMs(year, month, day)).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !isNationalHoliday(date);
}

/** Soma `days` dias de calendário a uma data ISO (aritmética em UTC, sem fuso). */
export function addCalendarDays(date: IsoDate, days: number): IsoDate {
  const { year, month, day } = parseIso(date);
  return formatMs(utcMs(year, month, day) + days * DAY_MS);
}

/** Recua para o último dia útil igual ou anterior à data. */
export function previousBusinessDay(date: IsoDate): IsoDate {
  let current = date;
  while (!isBusinessDay(current)) {
    current = addCalendarDays(current, -1);
  }
  return current;
}

/**
 * Sugestão de 1º vencimento (DEF-020): hoje + 30 dias; se cair em fim de semana ou feriado nacional,
 * recua para o último dia útil anterior. `today` em "AAAA-MM-DD" (ver `todayInBrt`).
 */
export function firstDueDateSuggestion(today: IsoDate): IsoDate {
  return previousBusinessDay(addCalendarDays(today, FIRST_DUE_OFFSET_DAYS));
}
