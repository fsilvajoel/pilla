/** Plataforma do celular, para escolher o caminho da agenda (RF-68, ADR-0019, E19 D5). */
export type CalendarPlatform = "ios" | "android" | "other";

export interface CalendarNavigator {
  userAgent: string;
  maxTouchPoints: number;
}

export function detectCalendarPlatform(nav: CalendarNavigator): CalendarPlatform {
  const ua = nav.userAgent;
  if (/iPhone|iPod|iPad/i.test(ua)) return "ios";
  // iPadOS 13+ se apresenta como Mac, mas tem tela de toque.
  if (/Macintosh/i.test(ua) && nav.maxTouchPoints > 1) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}
