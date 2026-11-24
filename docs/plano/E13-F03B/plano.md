# Plano E13-F03B: web, tela de alertas com os blocos de parcelas

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-50, RN-E01, ADR-0005, ADR-0013, `docs/plano/E13-F02A/plano.md` (contrato), `docs/plano/E13.md` D2, D8 e D10, `docs/plano/E10-F08/plano.md`. Sem teste de componente (ADR-0017, emenda); cobertura pelo E2E da F04A e revisão visual.

## Dependência
Depende da F02A (consulta), da E10-T15 e da E9-T13. Roda em paralelo à E11.

## Escopo

Entra:
- `apps/web/lib/api/dashboard.ts`: `getDashboardToday()`, parseado com `dashboardTodayResponse`.
- `/alertas` (`page.tsx`, `loading.tsx`, `error.tsx`, `dynamic = "force-dynamic"`) com cabeçalho "Alertas" e a descrição "Parcelas em dd/mm/aaaa (hoje em Brasília)" (a partir de `referenceDate`), e três blocos nesta ordem, cada um com título "Nome (contagem) · R$ total":
  - "Vencendo hoje" (vazio: "Nenhuma parcela vencendo hoje.");
  - "Vencendo na semana" (vazio: "Nenhuma parcela vencendo na semana.");
  - "Atrasadas" (vazio: "Nenhuma parcela atrasada."); cada linha mostra também "N dias de atraso" ("1 dia de atraso" no singular), encargos e total a pagar.
- Linha: pessoa, número do contrato (link para `/emprestimos/{loanId}`), parcela, vencimento (dd/mm/aaaa), valor em aberto e situação (selo com o rótulo de `installmentStatusLabel` para OPEN, PARTIAL, OVERDUE e OVERDUE_PARTIAL).
- Item "Alertas" no menu lateral.
- O bloco de pendentes é a F03C; a F03B não o exibe sozinha (D2). Hoje a `page.tsx` já monta os dois (ver F03C).

Fora: bloco de pendentes (F03C); filtros; paginação; ações sobre parcela.

Cartões: `docs/plano/E13.yaml` (E13-T11, tela: `skills` shadcn, tailwind-css, react-best-practices e accessibility).

## Contrato
- `getDashboardToday(): Promise<DashboardTodayResponse>` (`GET /dashboard/today`).
- `InstallmentBlocks({dueToday, dueThisWeek, overdue})` em `apps/web/components/alerts/installment-blocks.tsx`: recebe os três blocos do schema; `aria-labelledby` por seção.

## Arquivos de produção

| Arquivo | Domínio | Teste | Motivo |
|---|---|---|---|
| `apps/web/lib/api/dashboard.ts` | não | tdd | - |
| `apps/web/components/alerts/installment-blocks.tsx` | não | tdd | exibição condicional (vazio, singular/plural de dias, selo), coberta pelo E2E |
| `apps/web/app/(admin)/alertas/page.tsx` | não | dispensa-estilo | só compõe cabeçalho e blocos a partir do `GET`; sem condição nem cálculo |
| `apps/web/app/(admin)/alertas/loading.tsx` | não | dispensa-estilo | esqueleto de carregamento, só layout |
| `apps/web/app/(admin)/alertas/error.tsx` | não | dispensa-estilo | tela de erro padrão, só layout |

`admin-nav.tsx` e `lib/labels.ts` são compartilhados.

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| resposta de `GET /dashboard/today` | `dashboardTodayResponse` | - | - | bloco faltando, chave desconhecida, decimal em centavos | `apiFetch` falha o parse; tela de erro | F02A A10 a A12 |
| rota `/alertas` | sem parâmetros | - | - | - | - | - |

## Riscos
- A tela depende de a API devolver `pendingReview` (campo obrigatório); a F03B por si ignora o bloco, a `page.tsx` atual já o exibe via F03C.
- Linha duplicada na chave da tabela: a chave é `loanId-parcela`, única por bloco.
- Dados sempre frescos: `force-dynamic` evita prerender com data velha.

## Dependências
F02A, E10-T15, E9-T13 (`DataTable`, `EmptyState`, `StatusBadge`, `PageHeader`). Destrava F03C e F04A.

## Critérios de aceite

### A1: a tela mostra os três blocos
- entrada: ADMIN abre `/alertas` com parcelas vencendo hoje, na semana e atrasadas
- domínio: resposta da F02A
- saída: título "Alertas", descrição com a data de referência em dd/mm/aaaa e os blocos "Vencendo hoje", "Vencendo na semana" e "Atrasadas", nessa ordem
- erro: nenhum
- fonte: RF-50; F02A A1 a A3
- camada: e2e

### A2: título bate com as linhas
- entrada: blocos com N itens e total T
- domínio: `count`, `totalCents`
- saída: título "Nome (N) · R$ T" (formato `1.234,56`), com N e T vindos da resposta; as linhas exibem os `items`
- erro: nenhum
- fonte: F02A A6
- camada: e2e

### A3: linha atrasada
- entrada: parcela atrasada 5 dias com encargos
- domínio: item `overdue`
- saída: a linha mostra "5 dias de atraso" ("1 dia de atraso" no singular), encargos em R$ maiores que zero (com carência 0), total a pagar e situação OVERDUE ou OVERDUE_PARTIAL
- erro: nenhum
- fonte: RF-50; RN-E01; F02A A7 a A9
- camada: e2e

### A4: linha comum
- entrada: parcela vencendo hoje ou na semana
- domínio: item `due`
- saída: pessoa, contrato (número como link), parcela, vencimento dd/mm/aaaa, valor em aberto e situação (rótulo de `installmentStatusLabel`)
- erro: nenhum
- fonte: RF-50
- camada: e2e

### A5: estados vazio, carregando e erro
- entrada: bloco sem itens; API lenta; API fora do ar ou resposta fora do schema
- domínio: -
- saída: texto vazio do bloco (Nenhuma parcela vencendo hoje., Nenhuma parcela vencendo na semana., Nenhuma parcela atrasada.); `loading.tsx` enquanto carrega; `error.tsx` na falha
- erro: tela de erro padrão na falha
- fonte: ADR-0013
- camada: e2e

### A6: links levam ao contrato
- entrada: clicar no número do contrato numa linha
- domínio: `loanId`
- saída: navega para `/emprestimos/{loanId}`
- erro: nenhum
- fonte: RF-50
- camada: e2e

### A7: menu e console
- entrada: ADMIN abre `/alertas`
- domínio: -
- saída: item "Alertas" no menu lateral, rota ativa marcada; nenhum erro no console
- erro: nenhum
- fonte: ADR-0013
- camada: e2e

### A8: cliente HTTP
- entrada: `getDashboardToday()`
- domínio: resposta da API
- saída: `GET /dashboard/today` parseado com `dashboardTodayResponse`
- erro: resposta fora do schema falha o parse
- fonte: E9-T15; F02A
- camada: unit

## Cenários
- C1 (A1, e2e): três contratos (hoje, semana, atrasado) cada um no seu bloco, em ordem.
- C2 (A2, e2e): o título de cada bloco traz contagem e total.
- C3 (A3, e2e): linha atrasada com "5 dias de atraso" e encargos diferentes de R$ 0,00.
- C4 (A4, e2e): linha de hoje e da semana com pessoa, vencimento e valor.
- C5 (A5, e2e): bloco vazio mostra o texto vazio.
- C6 (A6, e2e): o link da linha leva ao contrato (atrasada e de hoje).
- C7 (A7, e2e): menu "Alertas" e console sem erro.
- C8 (A8, unit): `getDashboardToday` faz `GET /dashboard/today` e parseia a resposta.

## Arquivos de teste previstos
- `apps/web/e2e/settings-alerts.e2e.ts` (camada e2e, arquivo da F04A; C1 a C7)
- `apps/web/lib/api/dashboard.test.ts` (novo; pacote `@pilla/web`; camada unit; C8)

## Pendências
- Ordem dos itens (Q2): a tela só exibe a ordem que a API devolve. Ver `docs/pendencias/README.md` (Q1 = DEC-E13-01, Q2 = DEC-E13-02, Q3 = DEC-E13-03); não bloqueia.
