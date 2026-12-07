import { addDays, isoDate } from "@pilla/finance";
import type { IsoDate } from "@pilla/finance";
import type { PortalLoanDetailResponse } from "@pilla/schemas";
import { portalTexts } from "./portal-texts";

/** Lembrete de pagamento na agenda do cliente: um por parcela (RF-68, ADR-0019). */
export interface PaymentReminder {
  /** Estável por contrato + parcela, para a agenda reconhecer o mesmo evento. */
  uid: string;
  number: number;
  total: number;
  dueDate: IsoDate;
}

const CRLF = "\r\n";
const MAX_LINE_OCTETS = 75;
const encoder = new TextEncoder();

/** Parcelas não pagas com vencimento >= hoje; contrato quitado não gera nada (RF-68, ADR-0019 D3). */
export function upcomingReminders(loan: PortalLoanDetailResponse, today: IsoDate): PaymentReminder[] {
  if (loan.situation === "PAID_OFF") return [];
  const total = loan.installments.length;
  return loan.installments
    .filter((item) => item.status !== "PAID" && item.dueDate >= today)
    .sort((a, b) => a.number - b.number)
    .map((item) => ({
      uid: `${loan.id}-${String(item.number)}@pilla`,
      number: item.number,
      total,
      dueDate: isoDate(item.dueDate),
    }));
}

/** Escape de texto iCalendar (RFC 5545 3.3.11). */
function escapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Dobra a linha em 75 octetos UTF-8 sem partir caractere; continuação começa com espaço (RFC 5545 3.1). */
function foldLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > MAX_LINE_OCTETS) {
      parts.push(current);
      current = " ";
      size = 1;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join(CRLF);
}

/** "2026-11-30" -> "20261130". */
function compactDate(date: IsoDate): string {
  return date.replaceAll("-", "");
}

/** Instante UTC no formato iCalendar: 20261130T120000Z. */
function utcStamp(now: Date): string {
  return `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
}

function alarm(trigger: string, description: string): string[] {
  return [
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(description)}`,
    `TRIGGER:${trigger}`,
    "END:VALARM",
  ];
}

/** Gera o .ics: evento de dia inteiro por parcela, alarmes 9h da véspera e 9h do dia, sem RRULE nem dado pessoal (RF-68, RF-69, D2, D4). */
export function buildRemindersIcs(reminders: readonly PaymentReminder[], now: Date): string {
  const stamp = utcStamp(now);
  const description = portalTexts.detail.reminders.eventDescription;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pilla//Lembretes de pagamento//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const reminder of reminders) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escapeText(reminder.uid)}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDate(reminder.dueDate)}`,
      `DTEND;VALUE=DATE:${compactDate(addDays(reminder.dueDate, 1))}`,
      `SUMMARY:${escapeText(portalTexts.detail.reminders.eventTitle(reminder.number, reminder.total))}`,
      `DESCRIPTION:${escapeText(description)}`,
      "TRANSP:TRANSPARENT",
      ...alarm("-PT15H", description),
      ...alarm("PT9H", description),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** Link do Google Agenda para uma parcela; o Google não aceita alarme (ADR-0019). */
export function googleCalendarUrl(reminder: PaymentReminder): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: portalTexts.detail.reminders.eventTitle(reminder.number, reminder.total),
    dates: `${compactDate(reminder.dueDate)}/${compactDate(addDays(reminder.dueDate, 1))}`,
    details: portalTexts.detail.reminders.eventDescription,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
