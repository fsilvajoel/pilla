# E19-F02: gerador do `.ics` e do link do Google Agenda

Decisões: [E19.md](../E19.md) (D2 a D4, D6)

## Escopo
Em `apps/web/lib/payment-reminders.ts`, funções puras, com `now` por parâmetro:
- `upcomingReminders(loan, today)`: parcelas que entram (D3).
- `buildRemindersIcs(reminders, now)`: texto iCalendar (RFC 5545).
- `googleCalendarUrl(reminder)`: link de um evento.

Tipos de `@pilla/schemas`; textos em `apps/web/lib/portal-texts.ts`.

## Critérios de aceite
- **A1** `PAID` e vencidas fora; a que vence hoje entra; "de 10" conta todas as parcelas do contrato.
- **A2** Dia inteiro: `DTSTART;VALUE=DATE` e `DTEND` no dia seguinte (virada de mês, ano e 29/02 testadas).
- **A3** `UID` estável por contrato + número da parcela; `DTSTAMP` em UTC; `VALARM` às 9h da véspera e 9h do dia.
- **A4** CRLF, escape de `\ ; ,` e quebra de linha, dobra em 75 octetos sem cortar caractere acentuado.
- **A5** Teste prova que a saída não tem nome, CPF, chave Pix, valor nem saldo (RF-69).
- **A6** Parâmetros do link codificados.

## Dependências
Nenhuma.
