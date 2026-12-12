import { isoDate } from "@pilla/finance";
import type { PortalLoanDetailResponse } from "@pilla/schemas";
import { describe, expect, it } from "vitest";
import { buildRemindersIcs, googleCalendarUrl, upcomingReminders, type PaymentReminder } from "./payment-reminders";

type Installment = PortalLoanDetailResponse["installments"][number];

const installment = (number: number, dueDate: string, status: Installment["status"] = "OPEN"): Installment => ({
  number,
  dueDate,
  amountCents: 777701,
  paidCents: 0,
  lateChargesCents: 0,
  status,
});

const loanWith = (
  installments: Installment[],
  situation: PortalLoanDetailResponse["situation"] = "CURRENT",
): PortalLoanDetailResponse => ({
  id: "loan-1",
  loanNumber: "L-0001",
  situation,
  principalCents: 1000000,
  totalCents: 1200000,
  paidCents: 0,
  discountCents: 0,
  outstandingCents: 987654,
  lateChargesCents: 0,
  nextInstallment: null,
  openEnded: null,
  installments,
  payments: [],
});

const reminder = (dueDate: string, number = 3, total = 10): PaymentReminder => ({
  uid: `loan-1-${String(number)}@pilla`,
  number,
  total,
  dueDate: isoDate(dueDate),
});

const NOW = new Date("2026-11-30T12:34:56.789Z");

describe("upcomingReminders", () => {
  const today = isoDate("2026-11-30");

  it("keeps unpaid installments due today or later, drops PAID and overdue (A1)", () => {
    const loan = loanWith([
      installment(1, "2026-10-30", "PAID"),
      installment(2, "2026-11-29"),
      installment(3, "2026-11-30"),
      installment(4, "2026-12-30", "PARTIAL"),
      installment(5, "2027-01-30", "PAID"),
    ]);
    const result = upcomingReminders(loan, today);
    expect(result.map((r) => r.number)).toEqual([3, 4]);
    expect(result.every((r) => r.total === 5)).toBe(true);
    expect(result[0]?.uid).toBe("loan-1-3@pilla");
  });

  it("orders by number", () => {
    const loan = loanWith([installment(2, "2026-12-30"), installment(1, "2026-12-01")]);
    expect(upcomingReminders(loan, today).map((r) => r.number)).toEqual([1, 2]);
  });

  it("returns nothing for a PAID_OFF contract", () => {
    expect(upcomingReminders(loanWith([installment(1, "2026-12-30")], "PAID_OFF"), today)).toEqual([]);
  });
});

describe("buildRemindersIcs", () => {
  it("builds a calendar with CRLF on every line, including the last (A4)", () => {
    const ics = buildRemindersIcs([reminder("2026-12-15")], NOW);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const header of ["VERSION:2.0", "PRODID:", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"]) {
      expect(ics).toContain(`\r\n${header}`);
    }
  });

  it("emits an all-day event with UID, UTC DTSTAMP and neutral text (A2, A3)", () => {
    const ics = buildRemindersIcs([reminder("2026-12-15")], NOW);
    expect(ics).toContain("UID:loan-1-3@pilla\r\n");
    expect(ics).toContain("DTSTAMP:20261130T123456Z\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261215\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20261216\r\n");
    expect(ics).toContain("SUMMARY:Pagamento: parcela 3 de 10\r\n");
    expect(ics).toContain("TRANSP:TRANSPARENT\r\n");
    expect(ics).not.toContain("RRULE");
  });

  it("has two display alarms: 9h the day before and 9h the same day (A3)", () => {
    const ics = buildRemindersIcs([reminder("2026-12-15")], NOW);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics.match(/ACTION:DISPLAY/g)).toHaveLength(2);
    expect(ics.match(/DESCRIPTION:/g)).toHaveLength(3);
    expect(ics).toContain("TRIGGER:-PT15H\r\n");
    expect(ics).toContain("TRIGGER:PT9H\r\n");
  });

  it("rolls DTEND over month, year and leap day (A2)", () => {
    const cases: Array<[string, string]> = [
      ["2026-11-30", "20261201"],
      ["2026-12-31", "20270101"],
      ["2028-02-28", "20280229"],
      ["2028-02-29", "20280301"],
      ["2027-02-28", "20270301"],
    ];
    for (const [due, end] of cases) {
      expect(buildRemindersIcs([reminder(due)], NOW)).toContain(`DTEND;VALUE=DATE:${end}\r\n`);
    }
  });

  it("emits one VEVENT per reminder", () => {
    const ics = buildRemindersIcs([reminder("2026-12-15", 3), reminder("2027-01-15", 4)], NOW);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("escapes backslash, semicolon, comma and newline in the uid (A4)", () => {
    const odd: PaymentReminder = { ...reminder("2026-12-15"), uid: "a\\b;c,d\ne@pilla" };
    expect(buildRemindersIcs([odd], NOW)).toContain("UID:a\\\\b\\;c\\,d\\ne@pilla\r\n");
  });

  it("folds lines at 75 octets without splitting accented characters (A4)", () => {
    const long: PaymentReminder = { ...reminder("2026-12-15"), uid: `${"é".repeat(60)}@pilla` };
    const ics = buildRemindersIcs([long], NOW);
    const encoder = new TextEncoder();
    const lines = ics.split("\r\n");
    expect(lines.every((line) => encoder.encode(line).length <= 75)).toBe(true);
    expect(lines.some((line) => line.startsWith(" "))).toBe(true);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain(`UID:${"é".repeat(60)}@pilla\r\n`);
  });

  it("has no personal or payment data (A5, RF-69)", () => {
    const loan = loanWith([installment(1, "2026-12-15")]);
    const ics = buildRemindersIcs(upcomingReminders(loan, isoDate("2026-11-30")), NOW);
    expect(ics).not.toMatch(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/);
    expect(ics).not.toMatch(/R\$|7777[,.]?01|9876[,.]?54|777701|987654|pix|saldo|CPF/i);
    expect(ics).not.toContain("L-0001");
  });
});

describe("googleCalendarUrl", () => {
  it("builds an encoded template link with next-day end (A6)", () => {
    const url = new URL(googleCalendarUrl(reminder("2026-12-31")));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Pagamento: parcela 3 de 10");
    expect(url.searchParams.get("dates")).toBe("20261231/20270101");
    expect(url.searchParams.get("details")).toBe("Entre no portal para ver o valor e pagar.");
  });

  it("percent-encodes the parameters", () => {
    const raw = googleCalendarUrl(reminder("2026-12-15"));
    expect(raw).not.toContain(" ");
    expect(raw).toContain("text=Pagamento%3A+parcela+3+de+10");
  });
});
