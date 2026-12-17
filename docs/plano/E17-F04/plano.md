# E17-F04: Tela inicial com o que já existe

Plano geral e decisões: [E17.md](../E17.md) (D1, D6). Modelo: [`docs/estudo/painel-admin/`](../../estudo/painel-admin/).

## Escopo
- Página `/` em `apps/web/app/(admin)/page.tsx` (remove o placeholder `apps/web/app/page.tsx`).
- Menu: item "Início" no topo de `ADMIN_NAV_ITEMS`; grupo "Ferramentas" (Simular, Configurações); contador de
  Alertas (atrasadas, vermelho) e de Pagamentos (a conferir, amarelo) vindos de `getDashboardToday`.
- Saudação, data em Brasília e os 4 atalhos (Aporte/retirada, Pessoa, Empréstimo, Registrar pagamento).
- Faixa "hoje" (4 blocos) reaproveitando `components/alerts/installment-blocks.tsx` ou extraindo dele.
- 5 KPIs com `getTreasurySummary`, reaproveitando `components/treasury/summary-cards.tsx`.
- "Cobrar primeiro" (top 5 atrasadas, maior atraso primeiro) e "Pagamentos a conferir" com `getDashboardToday`.
- "Últimas movimentações" (5) com `getAccountStatement` do Caixa.
- Espaço reservado (esqueleto) para gráfico e saúde da carteira, preenchido na F05.

## Critérios de aceite
- A1. Layout bate com o modelo em 1280 px e 390 px, sem rolagem horizontal no celular.
- A2. Cada bloco e KPI leva à tela de origem filtrada (`/alertas?bloco=…`, `/pagamentos?status=PENDING_REVIEW`, `/caixa`, `/emprestimos/{id}`).
- A3. "Receber" abre o registro de pagamento já com o contrato; "Conferir" abre o pagamento.
- A4. Um bloco com erro mostra mensagem só nele (D6).
- A5. Só componentes shadcn e tokens de `globals.css`; nenhum valor de cor solto.

## Riscos
- Mover Simular/Configurações quebrar links do E2E existente: rodar o E2E do menu.

## Dependências
Nenhuma (só APIs que já existem).

## Estado do código
Existem `lib/api/dashboard.ts` (`getDashboardToday`), `lib/api/treasury.ts` (`getTreasurySummary`,
`getAccountStatement`), `components/shared/admin-nav.tsx`, `components/treasury/summary-cards.tsx`,
`components/alerts/installment-blocks.tsx`, `components/shared/status-badge.tsx`. Implementada em
`apps/web/app/(admin)/page.tsx`; os testes dos clientes de API estão em `apps/web/lib/api/dashboard.test.ts`.
Sem teste de tela nesta fase, conforme ADR-0017.
