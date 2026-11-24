# Plano E13-F02B: painel de alertas, pagamentos pendentes de conferência

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-50 e RF-20, ADR-0002, ADR-0004, ADR-0005, RFC-004 §3 e §6, RFC-005 §5, `docs/plano/E13-F02A/plano.md` (contrato), `docs/plano/E10.md` D5, `docs/plano/E11.md`, `docs/pendencias/README.md` (Q1 = DEC-E13-01, Q2 = DEC-E13-02, Q3 = DEC-E13-03).

## Dependência

Depende da F02A e do `POST /payments` da E11 (E11-F02, cartão E11-T04), que grava `PENDING_REVIEW`. Os testes semeiam linhas `PENDING_REVIEW` direto no banco; só o E2E (F04B) precisa da rota real. Esta feature só lê `docs/plano/E11*`.

## Escopo

Entra:
- Porta pública de leitura `listPendingReviewPayments(db, {limit?})` em `apps/api/src/payments/public/pending-payments.ts` (entregue pela E11-F02 como "contrato da E13"; leitor em `payments/infra/pending-reader.ts`): pagamentos `PENDING_REVIEW`, do mais antigo para o mais novo (`createdAt` asc, desempate `id`), com `id`, `loanId`, `personId`, `amountCents`, `paidAt`, `method`, `createdAt`. `count` e `totalCents` cobrem todas as pendentes; `items` respeita `limit` (padrão 50, máximo 200).
- O painel (`DashboardService.today`) troca o `pendingReview` vazio da F02A pela leitura real, com `limit` 200: o `lending` junta `loanNumber` e `loanStatus` (`selectLoansByIds`, qualquer status) e `personName` (`people/public`).
- Inclui pagamento de contrato DRAFT, com `loanStatus` DRAFT (decisão da E11, 20/11: DRAFT aceita pendente e só aloca na confirmação).

Fora: confirmar, recusar ou estornar (E11-F03, F04); o contrato do schema (fechado na F02A: esta feature não altera `packages/schemas`); paginação além do teto (DEC-E13-01 b: teto de 200 mantido; o aviso na tela é da F03C, critério A8).

Cartões: `docs/plano/E13.yaml` (E13-T09 testes, E13-T10 implementação).

## Contrato

Sem schema novo. `pendingReviewItem` e `block` como na F02A. `count` = número de pagamentos pendentes (todos); `totalCents` = soma de `amountCents` de todos; `items` = até 200, do mais antigo ao mais novo.

- Porta: `listPendingReviewPayments(db: Database, opts?: {limit?: number}): Promise<PendingPaymentsSummary>`; `PendingPayment` traz só ids, valores e `createdAt`.
- Painel: `pendingReviewBlock(pending, loansById, namesById): Block<PendingReviewItem>`; contrato ou pessoa ausente lança `ProblemException("INTERNAL_ERROR")` (500, detail fixo).

## Regras

| Regra | Fonte |
|---|---|
| Só `PENDING_REVIEW`; `CONFIRMED` e `REVERSED` ficam fora (e `REJECTED`, quando existir, E11-T16) | RF-50, RFC-005 §5 |
| Mais antigo primeiro (`createdAt` asc, desempate por `id`) | decisão desta feature (DEC-E13-02 em `E13-pendencias-pm.md`, padrão aplicado) |
| O painel mostra no máximo 200 itens; `count` e `totalCents` cobrem todos | decisão do Joel em 24/11 (DEC-E13-01 b: manter 200 e a tela avisa) |
| Pagamento de contrato em qualquer status (DRAFT, ACTIVE, fechado depois) aparece com o `loanStatus` | E11 20/11; Q3 |
| `payments` não importa `lending`; `lending` lê `payments` só por `payments/public` | ADR-0002 |
| Contrato ou pessoa sumido de um pagamento pendente é inconsistência: 500, não item parcial | RFC-004 §6 (`INTERNAL_ERROR`) |

## Arquivos de produção

| Arquivo | Domínio | Teste | Motivo |
|---|---|---|---|
| `apps/api/src/payments/public/pending-payments.ts` | não | tdd | - |
| `apps/api/src/payments/infra/pending-reader.ts` | não | tdd | - |
| `apps/api/src/lending/application/dashboard-today.ts` | sim | tdd | - |
| `apps/api/src/lending/application/dashboard-service.ts` | não | tdd | - |

`infra/loan-queries.ts` (`selectLoansByIds`) é compartilhado e fica fora de `sources`. Os dois primeiros arquivos também pertencem à E11-F02.

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| rota `GET /dashboard/today` | sem entrada | - | - | - | - | F02A |
| `limit` da porta (interno) | inteiro | 1 | 200 | 0, -5, 999 | ajustado para 1..200, sem erro | `pending-payments.ts` |
| linhas `payments.status` | `PENDING_REVIEW` | - | - | `CONFIRMED`, `REVERSED` | não entram | RFC-005 §5 |

## Riscos
- Fila com mais de 200 pendentes: o bloco mostra os 200 mais antigos e `count` maior que a lista (DEC-E13-01 b; a F03C avisa na tela).
- Pendente de contrato fechado depois do registro: aparece com o status real (Q3).
- Contrato removido à mão no banco derruba o painel inteiro com 500 (C14); aceito por ser inconsistência de dados.
- Cartões T09/T10 citavam `pending-review-reader.ts`; o código real é `pending-reader.ts` + `pending-payments.ts` (ajustado aqui).

## Dependências
F02A (contrato e blocos de parcelas), E11-F02 (tabela, porta e `POST /payments`), E5 (`payments.payments`, índice `payments_pending_review_idx`), `people/public`. Destrava F03C e F04B.

## Critérios de aceite

### A1: a porta devolve só PENDING_REVIEW
- entrada: pagamentos PENDING_REVIEW, CONFIRMED e REVERSED, de contratos DRAFT e ACTIVE
- domínio: `payments.status`
- saída: só os PENDING_REVIEW, qualquer que seja o contrato; fila vazia = `count` 0, `totalCents` 0, sem itens
- erro: nenhum
- fonte: RF-50; RFC-005 §5
- camada: unit

### A2: ordem da porta
- entrada: pendentes com `createdAt` distintos e dois com o mesmo `createdAt`
- domínio: `createdAt`, `id`
- saída: `createdAt` crescente; empate por `id`
- erro: nenhum
- fonte: decisão desta feature (Q2)
- camada: unit

### A3: contagem e total
- entrada: N pendentes
- domínio: linhas PENDING_REVIEW
- saída: `count` = N; `totalCents` = soma de `amountCents` de todos
- erro: nenhum
- fonte: contrato da F02A (D2)
- camada: unit, mut

### A4: campos do item
- entrada: pendente de contrato ACTIVE
- domínio: linhas, contratos e pessoas
- saída: item com `paymentId`, `loanId`, `loanNumber`, `personName`, `loanStatus`, `amountCents`, `paidAt`, `method`, `createdAt` corretos; pagamentos de várias pessoas e contratos resolvem cada um o seu nome e número
- erro: nenhum
- fonte: contrato da F02A
- camada: unit

### A5: contrato em rascunho
- entrada: pagamento PENDING_REVIEW de contrato DRAFT
- domínio: `loanStatus`
- saída: aparece com `loanStatus` DRAFT
- erro: nenhum
- fonte: E11 (decisão de 20/11)
- camada: unit

### A6: confirmar tira do bloco
- entrada: pendente confirmado pela rota da E11 e nova leitura do painel
- domínio: status
- saída: o pagamento sai do bloco; `count` e `totalCents` diminuem
- erro: nenhum
- fonte: RF-50; RF-20
- camada: unit

### A7: estornado e confirmado nunca aparecem
- entrada: pagamentos CONFIRMED e REVERSED
- domínio: status
- saída: ausentes do bloco
- erro: nenhum
- fonte: RF-50
- camada: unit

### A8: regressão dos blocos de parcelas
- entrada: os mesmos dados da F02A
- domínio: -
- saída: `dueToday`, `dueThisWeek` e `overdue` idênticos aos da F02A; o teste do `pendingReview` vazio com pendentes no banco é substituído por estes; sem pendentes o bloco é `{0, 0, []}`
- erro: nenhum
- fonte: D2
- camada: unit

### A9: teto de itens do painel
- entrada: mais de 200 pagamentos PENDING_REVIEW
- domínio: `limit` 200
- saída: `items` com os 200 mais antigos; `count` e `totalCents` cobrem todos. Decidido pelo Joel em 24/11 (DEC-E13-01 b)
- erro: nenhum
- fonte: DEC-E13-01 (b, 24/11); `pending-payments.ts` (padrão 50, máximo 200)
- camada: unit

### A10: inconsistência de dados
- entrada: pendente cujo contrato não existe
- domínio: `loanId`
- saída: nenhum item parcial
- erro: 500 `INTERNAL_ERROR` com detail fixo
- fonte: RFC-004 §6
- camada: unit

## Cenários
- C1 (A1, unit): a porta devolve só `PENDING_REVIEW`, de qualquer contrato.
- C2 (A1, unit): fila vazia é `count` 0, `totalCents` 0, sem itens.
- C3 (A2, unit): ordem por `createdAt` crescente, empate por `id`.
- C4 (A1, unit): a porta devolve objetos simples com os campos do contrato e nada além.
- C5 (A3, unit): `count` e `totalCents` somam todos os pendentes.
- C6 (A4, unit): item com campos de pagamento, contrato e pessoa.
- C7 (A2, unit): o bloco do painel segue do mais antigo ao mais novo.
- C8 (A5, unit): pagamento de contrato DRAFT aparece com `loanStatus` DRAFT.
- C9 (A7, unit): CONFIRMED e REVERSED nunca aparecem.
- C10 (A6, unit): confirmado, sai do bloco.
- C11 (A4, unit): várias pessoas e contratos resolvem o próprio nome e número.
- C12 (A8, unit): sem pendentes o bloco é `{0, 0, []}`.
- C13 (A8, unit): os três blocos de parcelas respondem como na F02A.
- C14 (A10, unit): contrato inexistente dá 500 em vez de item parcial.
- C15 (A9, unit): com mais de 200 pendentes o bloco traz 200 itens e `count` e `totalCents` de todos.
- C16 (A1, unit): `limit` da porta é ajustado a 1..200 (0 e 999).

## Arquivos de teste previstos
- `apps/api/src/lending/http/dashboard-pending.http.test.ts` (pacote `@pilla/api`; PGlite; camada unit; C5 a C16)
- `apps/api/src/payments/public/pending-payments.test.ts` (pacote `@pilla/api`; dono E11-F02; C1 a C4 e C16 vistos daqui)
- `apps/api/src/lending/http/dashboard-today.http.test.ts` (regressão, C13)

## Pendências
- Q1 (DEC-E13-01, decidida em 24/11, opção b): teto de 200 mantido, sem mudança nesta feature; o aviso é da F03C. Q2 e Q3: padrão aplicado, não bloqueiam. Ver `docs/pendencias/README.md` (Q1 = DEC-E13-01, Q2 = DEC-E13-02, Q3 = DEC-E13-03).
