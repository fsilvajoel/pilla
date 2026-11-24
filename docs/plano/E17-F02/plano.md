# E17-F02: Indicadores da carteira (`GET /dashboard/portfolio`)

Plano geral e decisões: [E17.md](../E17.md) (D2, D4, D5). Modelo: bloco "Saúde da carteira" em
[`docs/estudo/painel-admin/`](../../estudo/painel-admin/).

## Escopo
- Schema Zod em `packages/schemas/src/api/lending/dashboard-portfolio.ts`. Resposta:
  - `standing: { current, partial, overdue }`, cada um `{ count, outstandingCents }` (contratos ativos);
  - `delinquencyBps` (D4), `averageDaysOverdue` (D4);
  - `paidOffThisMonth: { count }`;
  - `endingSoon: { count, days: 30 }` (contratos ativos cuja última parcela vence em até 30 dias).
- Domínio puro em `apps/api/src/lending/domain/` usando `loanStanding` e `outstandingBalance` de `@pilla/finance`.
- Rota em `dashboard.controller.ts`, guard de admin.

## Critérios de aceite
- A1. Cada contrato ativo cai em exatamente uma situação; a soma de `count` = contratos ativos.
- A2. `delinquencyBps` = saldo em atraso ÷ saldo total × 10000, arredondado para baixo; carteira vazia = 0 (sem divisão por zero).
- A3. `averageDaysOverdue` é a média das parcelas em atraso; sem atraso = 0. Carência conta como em dia (mesma regra de `/dashboard/today`).
- A4. `paidOffThisMonth` conta contratos quitados no mês corrente de Brasília.
- A5. `endingSoon` não inclui contrato já quitado nem cancelado.
- A6. Nada é gravado (ADR-0005): a consulta não cria linha em tabela nenhuma.

## Riscos
- Divergir da contagem de atrasadas de `/dashboard/today`. Teste cruzado: mesmo cenário, mesma quantidade de atrasadas.

## Dependências
Nenhuma feature desta entrega.

## Estado do código
Nenhum código desta feature existe. Reaproveitar o carregamento de contratos/parcelas usado por `GET /dashboard/today`.
