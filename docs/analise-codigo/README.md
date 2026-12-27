# Análise de código — pilla

- **Data:** 2026-12-27
- **Ferramenta:** Archify 3.4.0 (Code Analysis), adaptador `typescript@5.9.3`
- **Tempo de preparo:** ~13 s (análise com exclusões; a 1ª execução sem excluir `.next` levou ~71 s e foi descartada por ruído de build)
- **Veredito:** atenção (2 erros, 15 avisos, 29 informativos)

## Escopo e limites

Monorepo `apps/` + `packages/` + `scripts/`, apenas TypeScript. Excluídos: `node_modules`, `dist`, `build`, `.next`, `.turbo`, `coverage`, `*.d.ts`, testes e arquivos gerados. Saídas brutas (JSON/HTML) não foram versionadas.

## Achados (erros e avisos)

| Local | Tipo | Severidade | Detalhe |
|---|---|---|---|
| `apps/api/src/access/application/admin-users.service.ts:2` | Ciclo entre módulos | erro | 6 módulos: access, core, lending, payments, people, treasury (168 arquivos) |
| `packages/schemas/src/index.ts:19` | Ciclo entre módulos | erro | schemas/src ↔ schemas/src/api ↔ schemas/src/events (65 arquivos) |
| `apps/api/src/core (módulo)` | Hub de acoplamento | aviso | 7 módulos dependem dele; ele depende de 5 |
| `apps/api/src/lending (módulo)` | Hub de acoplamento | aviso | 5 dependem; depende de 8 |
| `apps/web (módulo)` | Concentração | aviso | 51% das linhas analisadas (19.808 de 38.641) |
| `packages/schemas/src, /api, /events (módulos)` | Concentração | aviso | 12 dos outros 19 módulos (63%) dependem deles |
| `apps/web/components/payment-form.tsx:78` | Complexidade (PaymentForm) | aviso | CC 57 · 287 linhas |
| `apps/web/components/portal/portal-pix.tsx:48` | Complexidade (PortalPix) | aviso | CC 40 · 304 linhas |
| `apps/web/components/ui/chart.tsx:107` | Complexidade (ChartTooltipContent) | aviso | CC 32 · 124 linhas |
| `apps/web/components/loans/loan-detail-view.tsx:67` | Complexidade (LoanDetailView) | aviso | CC 29 · 166 linhas |
| `scripts/check-pendencias.mjs:10` | Complexidade (checkPendencias) | aviso | CC 27 · 43 linhas |
| `apps/web/components/shared/date-field.tsx:34` | Complexidade (DateField) | aviso | CC 26 · 124 linhas |
| `apps/api/src/lending/application/scheduled-prepayment.ts:237` | Complexidade (scheduledChangesOf) | aviso | CC 26 · 53 linhas |
| `apps/api/src/lending/application/loans-service.ts:1003` | Complexidade (LoansService.draftFromOrigin) | aviso | CC 25 · 106 linhas |
| `scripts/check-test-quality.mjs:106` | Complexidade (checkTestQuality) | aviso | CC 25 · 62 linhas |

Mais 29 achados informativos (19 de complexidade CC 15–24; 10 de `internal-leak`: módulos de `apps/api/src` e `packages/schemas` importados sem arquivo de entrada).

## Métricas

| Métrica | Valor |
|---|---|
| Arquivos analisados (TypeScript) | 539 |
| Linhas analisadas | 38.641 |
| Módulos | 20 |
| Achados | 46 (2 erros · 15 avisos · 29 info) |
| Ciclos entre módulos | 2 (nenhum ciclo de arquivo reportado) |
| Funções complexas | 9 avisos (CC ≥ 25) + 19 info (CC ≥ 15) |
| Acoplamento | 2 hubs · 4 concentrações · 10 internal-leak (info) |
| Imports externos não resolvidos | 1.228 (pacotes externos) |

### Maiores módulos

| Módulo | Arquivos | Linhas | Fan-in | Fan-out | Instabilidade |
|---|---|---|---|---|---|
| apps/web | 257 | 19808 | 0 | 3 | 1,00 |
| apps/api/src/lending | 40 | 4265 | 5 | 8 | 0,62 |
| apps/api/src/payments | 32 | 2788 | 3 | 8 | 0,73 |
| packages/schemas/src/api | 47 | 2151 | 1 | 1 | 0,50 |
| scripts | 9 | 1899 | 0 | 1 | 1,00 |
| apps/api/src/access | 29 | 1608 | 5 | 4 | 0,44 |
| packages/finance/src | 15 | 1321 | 3 | 0 | 0,00 |
| apps/api/src/people | 22 | 1155 | 5 | 3 | 0,38 |
| apps/api/src/treasury | 20 | 948 | 4 | 5 | 0,56 |
| apps/api/src/core | 25 | 837 | 7 | 5 | 0,42 |

## Lacunas

- Sem boundaries (regras de camadas) configuradas: arquitetura-alvo não verificada.
- Sem detecção de duplicação (duplicates desativado).
- Arquivos de teste e gerados (251) excluídos por papel; .next, .turbo, node_modules e dist ignorados.
- Python: 3 arquivos não analisados (um adaptador por execução).
- Só análise estática: sem execução, cobertura de testes ou rastreio em runtime. CC alta é sinal de manutenção, não defeito.

## Leitura rápida

1. O ciclo `access ↔ core ↔ lending/payments/people/treasury` em `apps/api` é o principal risco estrutural.
2. `packages/schemas` tem ciclo interno (index ↔ api ↔ events) e é dependência de 63% dos módulos.
3. `PaymentForm` (CC 57) e `PortalPix` (CC 40) concentram a complexidade; `apps/web` tem 51% das linhas.

Versão para navegador: [index.html](index.html)
