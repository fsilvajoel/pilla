# Plano E13-F03C: web, bloco de pagamentos pendentes em /alertas

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-50 e RF-20, `docs/plano/E13-F02B/plano.md`, `docs/plano/E13.md` D2 e D8, `docs/plano/E11.md`, `docs/pendencias/README.md` (Q1 = DEC-E13-01, Q2 = DEC-E13-02, Q3 = DEC-E13-03). Sem teste de componente (ADR-0017, emenda); cobertura pelo E2E da F04B e revisão visual.

## Dependência
Depende da F02B (bloco preenchido) e da F03B (a tela). Espera a E11-T04 pela cadeia da F02B.

## Escopo

Entra:
- `apps/web/components/alerts/pending-review-block.tsx`: bloco "Pagamentos pendentes de conferência (N) · R$ total" em `/alertas`, depois de "Atrasadas", com `count` e `totalCents` do bloco.
- Linha: pessoa, contrato (número como link para `/emprestimos/{loanId}`), valor, data do pagamento (`paidAt`, dd/mm/aaaa), forma (`paymentMethodLabel`: PIX, Boleto, Espécie, Transferência) e "Registrado em" (data de `createdAt` em Brasília); a ordem é a da API (mais antigo primeiro).
- Selo "Contrato em rascunho" quando `loanStatus` é DRAFT.
- Estado vazio "Nenhum pagamento aguardando conferência.".
- `apps/web/app/(admin)/alertas/page.tsx` monta o bloco com `pendingReview` da resposta.

Fora: confirmar ou estornar na própria tela (ficam nas telas da E11-F05; este bloco só leva ao contrato). Se a E11-F05 definir uma rota da fila de conferência, o título do bloco passa a linkar para ela (ajuste de uma linha, sem decisão nova). Aviso "Mostrando os 200 mais antigos de N" quando `count` > 200 (DEC-E13-01 = b, decidido em 24/11).

Cartões: `docs/plano/E13.yaml` (E13-T12, tela: `skills` shadcn, tailwind-css, react-best-practices e accessibility).

## Contrato
`PendingReviewBlock({count, totalCents, items}: {count: number; totalCents: number; items: readonly PendingReviewItem[]})` em `components/alerts/pending-review-block.tsx`, com `PendingReviewItem` de `@pilla/schemas` (F02A). Sem cliente novo: usa `getDashboardToday` da F03B.

## Arquivos de produção

| Arquivo | Domínio | Teste | Motivo |
|---|---|---|---|
| `apps/web/components/alerts/pending-review-notice.ts` | não | tdd | função pura que decide o aviso de A8 (`count` > itens mostrados) |
| `apps/web/components/alerts/pending-review-block.tsx` | não | tdd | exibição condicional (vazio, selo de rascunho, rótulo da forma), coberta pelo E2E |
| `apps/web/app/(admin)/alertas/page.tsx` | não | dispensa-estilo | só compõe; sem condição nem cálculo (arquivo compartilhado com a F03B) |

`lib/labels.ts` é compartilhado e fica fora de `sources`.

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| `pendingReview` da resposta | `{count, totalCents, items: pendingReviewItem[]}` | `count` 0 | sem teto na tela (a API devolve até 200 itens, DEC-E13-01 b) | item sem campo, `amountCents` 0, decimal | parse da API falha: tela de erro | F02A A11 e A12 |
| `loanStatus` | status de contrato | - | - | - | selo só para DRAFT | E11 20/11 |

## Riscos
- Mais de 200 pendentes: o título mostra `count` real, a tabela só 200 linhas e a tela avisa "Mostrando os 200 mais antigos de N" (DEC-E13-01 b, 24/11).
- `createdAt` é instante UTC: a data exibida usa o fuso de Brasília (`America/Sao_Paulo`); perto da meia-noite UTC não pode trocar de dia.
- Duplicação do bloco ao compor `page.tsx` (já ocorreu, corrigida no commit `de69514`); o E2E conta uma linha por pagamento.

## Dependências
F02B, F03B, E9-T13 (`DataTable`, `EmptyState`, `Badge`). Destrava F04B.

## Critérios de aceite

### A1: o bloco mostra o pagamento pendente
- entrada: um pagamento PENDING_REVIEW de R$ 100,00 em contrato ACTIVE
- domínio: item da resposta
- saída: no bloco, uma linha com pessoa, número do contrato (link), "R$ 100,00", data do pagamento, forma ("PIX") e "Registrado em"; título "Pagamentos pendentes de conferência (1) · R$ 100,00"
- erro: nenhum
- fonte: RF-50; RF-20; F02B A4
- camada: e2e

### A2: título bate com a resposta
- entrada: bloco com `count` N e `totalCents` T
- domínio: `pendingReview`
- saída: título "Pagamentos pendentes de conferência (N) · R$ T" com os valores da resposta (não conta as linhas da tela)
- erro: nenhum
- fonte: F02B A3
- camada: e2e

### A3: sem pendentes
- entrada: bloco `{0, 0, []}`
- domínio: -
- saída: título com (0) e R$ 0,00 e o texto "Nenhum pagamento aguardando conferência."
- erro: nenhum
- fonte: F02B A1
- camada: e2e

### A4: contrato em rascunho
- entrada: pendente de contrato DRAFT
- domínio: `loanStatus`
- saída: selo "Contrato em rascunho" ao lado do número; contrato ACTIVE não tem selo
- erro: nenhum
- fonte: F02B A5; E11 20/11
- camada: e2e

### A5: rótulo da forma de pagamento
- entrada: pendentes com PIX, BOLETO, CASH e BANK_TRANSFER
- domínio: `method`
- saída: "PIX", "Boleto", "Espécie", "Transferência" (`paymentMethodLabel`)
- erro: nenhum
- fonte: `lib/labels.ts`
- camada: e2e

### A6: link e ordem
- entrada: clicar no número do contrato; vários pendentes
- domínio: `loanId`, ordem da API
- saída: navega para `/emprestimos/{loanId}`; as linhas seguem a ordem da API, do mais antigo ao mais novo
- erro: nenhum
- fonte: RF-50; F02B A2
- camada: e2e

### A7: confirmado sai do bloco
- entrada: pagamento confirmado pela API e recarga de `/alertas`
- domínio: status
- saída: a linha some e o título diminui
- erro: nenhum
- fonte: F02B A6
- camada: e2e

### A8: aviso quando há mais de 200 pendentes (DEC-E13-01 b)
- entrada: bloco com `count` N > 200 e `items` com 200 linhas
- domínio: `count`, `items.length`
- saída: acima da tabela, o texto "Mostrando os 200 mais antigos de N"; com `count` <= 200 o aviso não aparece
- erro: nenhum
- fonte: DEC-E13-01 (b, Joel, 24/11); F02B A9
- camada: unit (função `pendingReviewTruncationNotice`) e e2e (precisa de 201 pendentes; pendente)

## Cenários
- C1 (A1, e2e): o pagamento registrado aparece com pessoa, valor e link.
- C2 (A2, e2e): título com contagem e total da resposta.
- C3 (A3, e2e): sem pendentes mostra o estado vazio.
- C4 (A4, e2e): contrato DRAFT mostra o selo.
- C5 (A5, e2e): rótulos das quatro formas.
- C6 (A6, e2e): link leva ao contrato; ordem do mais antigo ao mais novo.
- C7 (A7, e2e): confirmar tira a linha do bloco.
- C8 (A8, unit): `pendingReviewTruncationNotice` devolve "Mostrando os 200 mais antigos de N" quando `count` > itens mostrados e nada com `count` igual ou menor.
- C9 (A8, e2e): com mais de 200 pendentes a tela mostra o aviso; com 200 ou menos, não (pendente: exige 201 pagamentos no e2e).

## Arquivos de teste previstos
- `apps/web/components/alerts/pending-review-notice.test.ts` (camada unit, C8)
- `apps/web/e2e/alerts-pending.e2e.ts` (camada e2e, arquivo da F04B; C1, C6 e C7 hoje; C2 a C5 pedem dados extras, ver F04B)

## Pendências
- Q1 (DEC-E13-01, decidida em 24/11, opção b): teto de 200 itens e a tela avisa (critério A8). Aviso implementado em `pending-review-notice.ts` e no bloco (24/11); falta o e2e com mais de 200 pendentes. Ver `docs/pendencias/README.md` (Q1 = DEC-E13-01, Q2 = DEC-E13-02, Q3 = DEC-E13-03).
