# Limpeza de testes — resumo (26/12/2026)

Auditoria de leitura: 311 arquivos de teste lidos inteiros, em 12 lotes. **Nada foi apagado.** A lista caso a caso está em [lista-detalhada.md](lista-detalhada.md).

## Números

| Área | Arquivos | Casos | Remover | % | KEEP / TRIM / REMOVE (arquivos) |
|---|---|---|---|---|---|
| api · access | 21 | 266 | 79 | 30% | 1 / 18 / 2 |
| api · core, db, log, app | 26 | 152 | 70 | 46% | 4 / 14 / 8 |
| api · lending/http | 22 | 321 | 108 | 34% | 1 / 21 / 0 |
| api · lending núcleo | 21 | 161 | 77 | 48% | 3 / 11 / 7 |
| api · payments/http | 15 | 245 | 47 | 19% | 5 / 10 / 0 |
| api · payments núcleo | 25 | 144 | 61 | 42% | 9 / 14 / 2 |
| api · people + treasury | 38 | 303 | 81 (+~85 linhas de `it.each`) | 27% | 10 / 23 / 5 |
| web · lib | 45 | 298 | 102 | 34% | 15 / 22 / 8 |
| web · telas, componentes, e2e | 40 | 232 | 129 | 56% | 9 / 18 / 13 |
| packages/finance | 15 | 173 | 16 | 9% | 5 / 10 / 0 |
| packages/schemas | 38 | 338 | 249 | 74% | 3 / 13 / 22 |
| scripts (harness) | 5 | 111 | 85 (ver decisão 4) | — | — |

"Casos" conta cada `it`/`it.each` declarado como 1. Em execução a suíte da API roda 2.135 testes (168 arquivos, ~6 min com 2 workers) e a de schemas 1.126.

## O que fica (núcleo)

Cálculo de parcela/juros/quitação/desconto/estorno/alocação, caixa idempotente, histórico append-only, autenticação/sessão/papéis, isolamento do portal (CPF A × B), rate limit, chave Pix/BR Code, constraints do banco, outbox, regressões de defeito real (DEF-xxx e commits `fix:`), `input-rules`, `proxy`, e2e de login, portal, empréstimo, pagamento e caixa.

## O que sai (padrões)

1. Recusas repetidas em 3 a 5 endpoints (404, UUID inválido, If-Match, chave extra, status não pendente). Fica uma por rota.
2. Tabelas de campo inválido nos http (endereços, chaves Pix, pessoas, caixa), que repetem o zod.
3. Matrizes de zod: ~400 testes em `schemas/api.test.ts` e ~72 em `events.test.ts` (obrigatório, enum, chave extra), mais 22 arquivos de schema que só testam o zod.
4. Snapshots de colunas e índices ("has exactly the columns", "has the indexes") nas tabelas.
5. Domínio puro que os http já exercitam.
6. Wrappers de API do web com `fetch` mockado, testes de rótulo/texto de UI, `actions.test.ts` que só conferem a chamada do mock.
7. Testes de ramo defensivo que só existem para fechar a cobertura de 100%.

## Decisões que cabem ao Joel

1. **Limite de cobertura.** Hoje: 100% em api, finance e schemas; 85% no web. Boa parte dos testes a remover existe só por isso. Remover sem mexer no limite quebra `pnpm verify`, o pre-push e o CI. Opções: (a) baixar o limite da api e dos schemas para o valor real medido depois da limpeza; (b) apagar o código defensivo/morto junto com o teste; (c) `v8 ignore` pontual. Recomendado: (a) para api e schemas, mantendo 100% em `packages/finance`, mais (b) onde o código é morto.
2. **Código morto confirmado** (sem nenhum import em produção; sai com o teste): `api/src/log/redact.ts` (e os 2 testes), `access/domain/admin-user.ts`, `lending/domain/loan-transitions.ts`, `treasury accountBalanceCents`. A tabela `core.attachments` não tem leitura nem escrita no código. `core/http/openapi.ts` é uma rota viva (`/openapi.json`), mas descreve só `/health` e ninguém a consome: decisão de produto.
3. **E2E.** Não rodam no CI. Cinco specs (`loans`, `payments`, `settings-alerts`, `alerts-pending` e o 3º caso de `treasury`) usam seletor/data de um formulário antigo e provavelmente já estão quebrados; o comentário do `playwright.config.ts` sobre "mock" está desatualizado. Decidir: consertar os que ficam ou apagar.
4. **Testes do harness Ada** (`scripts/gates.test.mts` 63 casos e `scripts/guard-hook.test.mts` 22 casos): só rodam em `pnpm test:harness`, que não está no `verify` nem no CI. O CLAUDE.md do projeto diz que os arquivos do harness não podem ser apagados; os testes podem ficar parados ou sair junto com a decisão sobre o harness.
5. **Dúvidas marcadas** (cada relatório lista): `portfolio-figures` e `loan-amendment` (lote 4), `security-headers`, `client.browser`, `payment-draft` (lote 8), `db-regen`, cortes de zod em `update-default-terms` e a matriz de eventos (privacidade) (lote 11).

## Defeito achado na suíte hoje

`apps/api/src/lending/http/loans-scheduled-prepayment.http.test.ts`, caso "GET /loans/{id} when ACTIVE returns the stored installments…": falha desde 20/12/2026. O teste usa a data real e a 1ª parcela vence em `2026-12-20`; hoje ela está vencida, entra multa/mora e o saldo vem 1.609.500 em vez de 1.599.000. Vai quebrar o CI do próximo push. Conserto: injetar o relógio ou usar datas relativas.

## Como aplicar (sugestão)

1. Consertar o teste dependente de data.
2. Decidir o limite de cobertura (decisão 1) e o destino dos e2e e do harness.
3. Aplicar por lote em PRs pequenos (api, web, schemas), com `pnpm verify` verde em cada um; nunca apagar o teste de uma regra sem conferir que o `--coverage` do arquivo de produção não caiu abaixo do limite acordado.
4. Remoções de dinheiro e segurança só depois das de baixo risco (schemas, snapshots, wrappers, texto de UI).
