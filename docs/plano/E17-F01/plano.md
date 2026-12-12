# E17-F01: Previsão de recebimentos por dia (`GET /dashboard/forecast`)

Plano geral e decisões: [E17.md](../E17.md) (D2, D4, D5). Modelo: gráfico "Recebimentos: próximos 14 dias" em
[`docs/estudo/painel-admin/`](../../estudo/painel-admin/).

## Escopo
- Schema Zod em `packages/schemas/src/api/lending/dashboard-forecast.ts`: query `days` (7 a 31, padrão 14);
  resposta `{ from, to, days: [{ date, expectedCents, receivedCents }], totals: { expectedCents, receivedCents } }`.
- Domínio puro em `apps/api/src/lending/domain/`: soma, por dia, o valor em aberto das parcelas que vencem no dia
  (`expectedCents`), a partir de hoje (D5) até hoje + `days` − 1.
- `receivedCents` por dia vem de porta nova em `payments/public` (pagamentos `CONFIRMED` agrupados por data de
  pagamento). Para dias futuros é 0.
- Rota em `dashboard.controller.ts`, mesmo guard de admin de `/dashboard/today`.

## Critérios de aceite
- A1. Sem `days`, devolve 14 dias corridos começando hoje (Brasília), todos presentes mesmo com valor 0.
- A2. `expectedCents` soma só o que falta pagar da parcela (parcial conta pelo restante); parcela quitada não entra.
- A3. Contrato cancelado ou quitado não entra; rascunho não entra.
- A4. `receivedCents` conta só pagamento `CONFIRMED`; `PENDING_REVIEW` e rejeitado não contam.
- A5. `totals` fecha com a soma dos dias.
- A6. `days` fora de 7..31 ou não inteiro: 400 `VALIDATION_FAILED` (problem+json). Sem sessão admin: 401/403.

## Riscos
- Fuso: parcela vencendo à meia-noite UTC cair no dia errado. Testar com relógio fixo às 23h de Brasília.
- Encargos de atraso não entram na previsão (só parcelas futuras); deixar explícito no teste.

## Dependências
Nenhuma feature desta entrega. Usa `@pilla/finance` (`outstandingBalance`) e o repositório de parcelas do `lending`.

## Estado verificado (12/12/2026)
Implementada. Evidência: `apps/api/src/lending/http/dashboard.controller.ts`,
`apps/api/src/lending/http/dashboard-forecast.http.test.ts`,
`apps/web/lib/api/dashboard.ts` e `apps/web/lib/api/dashboard.test.ts`. O teste HTTP cobre a janela, soma e validação
dos parâmetros; `pnpm verify` valida o conjunto da suíte. O E2E/manual visual do painel não faz parte deste plano.
