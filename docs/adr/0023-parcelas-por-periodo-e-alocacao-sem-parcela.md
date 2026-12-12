# ADR-0023 — Parcelas gravadas por período e alocação sem parcela

| Campo | Valor |
|---|---|
| Status | Aceito (09/12/2026) |
| Data | 2026-12-09 |
| Origem | [RFC-006](../rfc/RFC-006-juros-mensais-com-reforco.md) (pedido do Joel de 09/12/2026); altera os itens 1 e 3 da [ADR-0018](0018-cobranca-pix-no-portal.md) |

## Contexto
A modalidade "juros mensais (com reforço)" (`INTEREST_ONLY`) não tem data final: o contrato termina quando o principal
zera, e cada reforço muda o juro dos períodos seguintes. Hoje todas as parcelas são gravadas na ativação e são fatos
imutáveis ([ADR-0006](0006-registros-imutaveis-e-auditoria.md)); um pagamento só se distribui entre parcelas. Gravar o
cronograma inteiro é impossível (sem fim) e estaria errado a cada reforço; abater principal exige um destino que não é
parcela. Além disso, o Joel quer que o cliente dê reforço pelo portal, com valor escolhido por ele, e a ADR-0018 fixa
que o valor da cobrança nunca vem do navegador.

## Decisão
1. Em `INTEREST_ONLY`, a parcela de cada período é **gravada quando o período começa** (a 1ª na ativação; a `k` no
   vencimento da `k − 1`), com o juro calculado naquele instante, e depois não muda. As outras modalidades continuam
   com o cronograma inteiro na ativação.
2. Quem grava é uma função idempotente de `lending`, `ensureOpenEndedInstallments(loanId, today)`, que trava o contrato
   (`FOR UPDATE`) e conta com `UNIQUE (loan_id, number)`. É chamada na ativação, na confirmação de pagamento do
   contrato (antes de alocar, na mesma transação) e por uma rotina periódica de `lending` no molde do `OutboxPoller`.
3. Telas e API leem só parcelas gravadas. Simulação, previsão e cotação de reforço são **projeções** calculadas na hora
   pelas funções puras de `packages/finance`.
4. O valor que abate principal ainda não parcelado vira uma **alocação sem parcela** em `payment_allocations`
   (`installment_id` nulo, só principal, garantido por `CHECK`). O principal não parcelado e a dívida base são
   **calculados** a partir das parcelas gravadas e dessas alocações ([ADR-0005](0005-valores-derivados.md)); não viram
   coluna.
5. O pagamento ganha `kind` (`REGULAR` \| `PREPAYMENT`). `PaymentConfirmed` e `PaymentReversed` continuam na v1 com o
   campo opcional `prepaymentPrincipalCents`, omitido quando zero; `treasury` o lança como retorno de principal.
6. Estorno de pagamento com alocação sem parcela é bloqueado quando já existe parcela gravada depois da confirmação.
   A ordem entre parcelas gravadas e pagamentos confirmados (usada nesse bloqueio e na dívida base da RFC-006 §3.3) vem
   de `clock_timestamp()` tomado depois da trava do contrato, em `installments.created_at` e `payments.confirmed_at`.
7. **Altera a ADR-0018**: a opção de cobrança `PREPAYMENT` (só em `INTEREST_ONLY`) aceita valor informado pelo cliente,
   validado no servidor entre 1 centavo e o valor de quitação do dia (item 1); as opções passam a ser
   `NEXT_INSTALLMENT`, `OVERDUE_TOTAL` e `PREPAYMENT` (item 3). O aviso cria pagamento `PENDING_REVIEW` com
   `kind PREPAYMENT`; conferência, limites e o resto da ADR-0018/ADR-0020 não mudam.

## Consequências
- Contrato aberto sem cronograma infinito; reforço não apaga nem edita parcela.
- O saldo e a quitação dessa modalidade precisam somar o principal não parcelado. Esquecer isso faz "só juros pagos"
  parecer contrato quitado: todo cálculo de saldo passa por uma função única, com teste desse caso.
- Passa a existir uma rotina agendada em `lending`. Se ela atrasar, a próxima chamada grava as parcelas que faltam; um
  reforço confirmado nesse intervalo entra no juro delas.
- Reforço conferido com atraso pode valer um período depois (parcela já gravada não muda).
- `ConfirmedAllocation.installmentId` passa a ser opcional: quem agrupa por parcela precisa ignorar as alocações sem
  parcela ou tratá-las como principal não parcelado.
- Um parser estrito antigo recusa evento com o campo novo; durante o deploy o outbox reenvia até a instância nova
  consumir.
- No portal, o valor do reforço vem do cliente: a validação de faixa no servidor é obrigatória e coberta por teste.

## Alternativas consideradas
- **Cronograma inteiro na ativação, refeito a cada reforço** — apaga/edita fatos (ADR-0006) e não serve sem data final.
- **Gerar a parcela só ao consultar (sem rotina)** — o juro dependeria de quando alguém abriu a tela.
- **Reforço como parcela extra** — numeração e portal ficariam confusos; a parcela não teria juros nem vencimento reais.
- **Tabela própria de reforços em `lending`** — duplicaria o pagamento, que já é fato de `payments`.
- **Evento v2 em paralelo** — desnecessário com campo opcional omitido quando zero.

## Situação da implementação (12/12/2026)
A decisão ainda não está implementada no runtime: a API recusa `INTEREST_ONLY` na criação
(`apps/api/src/lending/http/loans-draft.http.test.ts`), e não há `ensureOpenEndedInstallments` nem rotina periódica de
geração. A declaração de `INTEREST_ONLY` no schema do banco e o cálculo de um período em `packages/finance` não
representam a implementação desta ADR.
