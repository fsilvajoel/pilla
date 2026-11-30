"use client";

import { CalendarPlusIcon } from "lucide-react";
import { useSyncExternalStore, type ReactElement } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { detectCalendarPlatform, type CalendarPlatform } from "@/lib/calendar-platform";
import { formatDate } from "@/lib/portal-format";
import { portalTexts } from "@/lib/portal-texts";

export interface ReminderItem {
  number: number;
  total: number;
  dueDate: string;
  googleUrl: string;
}

interface Props {
  loanId: string;
  reminders: readonly ReminderItem[];
}

const noopSubscribe = (): (() => void) => () => undefined;
const serverPlatform = (): CalendarPlatform => "other";
const clientPlatform = (): CalendarPlatform =>
  detectCalendarPlatform({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;
const LINK_BUTTON = "h-12 w-full text-base";

/** Um link do Google Agenda por parcela (E19 D5). */
function GoogleLinks({ items }: { items: readonly ReminderItem[] }): ReactElement {
  return (
    <ul className="space-y-1">
      {items.map((item) => (
        <li key={item.number}>
          <a
            href={item.googleUrl}
            {...EXTERNAL}
            className="flex min-h-11 items-center text-base underline underline-offset-4"
          >
            {portalTexts.detail.reminders.eventTitle(item.number, item.total)} · {formatDate(item.dueDate)}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Lembretes na agenda do cliente: o site só abre a agenda, nunca grava (RF-68, ADR-0019, E19 D1). */
export function PortalReminders({ loanId, reminders }: Props): ReactElement | null {
  const t = portalTexts.detail.reminders;
  // Snapshot de servidor "other": sem erro de hidratação; no cliente troca para a plataforma real.
  const platform = useSyncExternalStore(noopSubscribe, clientPlatform, serverPlatform);
  const [first, ...rest] = reminders;
  if (first === undefined) return null;

  const icsHref = `/portal/contratos/${loanId}/lembretes.ics`;
  const icsClass = buttonVariants({ variant: platform === "ios" ? "default" : "outline", className: LINK_BUTTON });

  const others =
    rest.length > 0 ? (
      <details className="rounded-md border p-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-base font-medium">{t.others}</summary>
        <GoogleLinks items={rest} />
      </details>
    ) : null;

  return (
    <Card>
      <CardContent className="space-y-4">
        <h2 className="text-xl font-semibold">{t.title}</h2>
        <p className="text-base">{t.intro}</p>
        {platform === "ios" && (
          <>
            <a href={icsHref} className={icsClass}>
              <CalendarPlusIcon aria-hidden="true" />
              {t.addAll}
            </a>
            <details className="rounded-md border p-3">
              <summary className="flex min-h-11 cursor-pointer items-center text-base font-medium">
                {t.otherCalendar}: {t.googleCalendar}
              </summary>
              <GoogleLinks items={reminders} />
            </details>
          </>
        )}
        {platform === "android" && (
          <>
            <Button asChild className={LINK_BUTTON}>
              <a href={first.googleUrl} {...EXTERNAL}>
                <CalendarPlusIcon aria-hidden="true" />
                {t.addNext}
              </a>
            </Button>
            {others}
            <a href={icsHref} className="flex min-h-11 items-center text-base underline underline-offset-4">
              {t.otherCalendar}
            </a>
          </>
        )}
        {platform === "other" && (
          <div className="space-y-3">
            <a href={icsHref} className={icsClass}>
              <CalendarPlusIcon aria-hidden="true" />
              {t.calendarFile}
            </a>
            <Button asChild variant="outline" className={LINK_BUTTON}>
              <a href={first.googleUrl} {...EXTERNAL}>
                {t.googleCalendar}: {t.addNext}
              </a>
            </Button>
            {others}
          </div>
        )}
        <p className="text-base">{t.notSynced}</p>
        <p className="text-sm text-muted-foreground">{t.openInBrowser}</p>
      </CardContent>
    </Card>
  );
}
