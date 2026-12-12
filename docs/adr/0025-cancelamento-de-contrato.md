# ADR-0025 — Cancelamento de contrato com estorno no Caixa (altera a 0006 em RN-C06)

| Campo | Valor |
|---|---|
| Status | Proposto (aguarda o Joel) |
| Data | 2026-12-09 |
| Origem | Pedido do dono do produto (Joel, 09/12/2026): contrato cadastrado por engano e já com pagamentos precisa sair do sistema sem "Baixar como perda". Estende a [ADR-0022](0022-edicao-de-contrato-ativo-sem-pagamento.md) (evento `LoanDisbursementReversed`); respeita a [ADR-0006](0006-registros-imutaveis-e-auditoria.md) (nada é apagado) |

## Contexto
Hoje o contrato ATIVO só sai de cena por quitação, renovação, renegociação ou baixa como perda (RN-C19). A baixa
conta como prejuízo da carteira e deixa o Caixa como está; não serve para cadastro errado (cliente, valor ou contrato
duplicado). A edição (ADR-0022) só vale sem pagamento. Falta um desfecho que desfaça o contrato inteiro, com o
dinheiro já movimentado, e que o Caixa volte ao que era antes dele.

## Decisão
- **Cancelar contrato** é uma ação própria, distinta de "Baixar como perda": `POST /loans/{id}/cancellation`
  (`If-Match`, corpo `{ reason }`, motivo obrigatório). Só ADMIN (toda a API administrativa é do ADMIN).
- **Estado**: o contrato vira `CANCELLED` (o mesmo status do cancelamento de rascunho), com `cancel_reason` (coluna
  nova, migração `lending/0002`) e `status_changed_at` como data do cancelamento. Nada é apagado: contrato, parcelas,
  pagamentos e alocações ficam, com auditoria `loan.cancelled_contract` (antes e depois, motivo).
- **Quem pode** (função pura `cancelBlockOf`, conferida com o contrato travado `FOR UPDATE` e a versão do `If-Match`):
  status ACTIVE ou PAID_OFF, sem `originLoanId` e sem sucessor (renovação/renegociação, em qualquer status).
  Rascunho tem o próprio cancelar; WRITTEN_OFF, RENEWED e RENEGOTIATED ficam de fora. Bloqueado responde
  `422 LOAN_NOT_CANCELLABLE` com o motivo no `detail`.
- **Única transação** (lending chama a API pública de payments, ADR-0002): na mesma transação que trava o contrato,
  (1) cada pagamento CONFIRMED é estornado como no estorno manual (alocações e pagamento marcados `REVERSED`, auditoria
  `payment.reversed`, evento `PaymentReversed`), sem reabrir o contrato; (2) cada aviso PENDING_REVIEW é rejeitado
  (`REJECTED`, auditoria `payment.rejected`); (3) o contrato vira CANCELLED; (4) um `LoanDisbursementReversed` (o
  mesmo da ADR-0022) devolve o desembolso à conta, datado no dia do cancelamento em Brasília. Qualquer falha desfaz
  tudo.
- **Caixa**: nenhum consumidor novo. `PaymentReversed` espelha os REPAYMENT do pagamento e `LoanDisbursementReversed`
  lança `REVERSAL`/`PRINCIPAL` de +valor. O que o contrato movimentou soma zero na conta ("o Caixa volta ao estado
  anterior ao contrato"); os estornos entram com a data do cancelamento e o extrato mostra cada par.
- **Idempotência**: cancelar de novo encontra CANCELLED e responde `422 LOAN_NOT_CANCELLABLE` (`ALREADY_CANCELLED`) sem
  gravar nada; reprocessar o outbox não duplica (`core.processed_events` e `UNIQUE(source_event_id, component)`).
- **Sai de saldos, alertas, indicadores e portal**: as consultas já filtram por ACTIVE (painel, previsão, alertas) ou
  ACTIVE/PAID_OFF (portal, quitados do mês); CANCELLED fica fora de todas, e pagamento em contrato CANCELLED já é
  recusado (RN-R09). Cobranças Pix antigas ficam como histórico, mas o portal não oferece mais o contrato.
- **Tela**: `Cancelar contrato` no detalhe (ACTIVE e PAID_OFF) abre uma confirmação que lista, vindo de
  `GET /loans/{id}/cancellation`, os pagamentos a estornar, os lançamentos do Caixa do contrato e o desembolso que
  volta, e pede o motivo.
- Migração: `lending/0002_loans_cancel_reason` (coluna `cancel_reason` anulável).

## Consequências
- Cadastro errado com pagamento sai sem prejuízo falso e sem mexer no Caixa à mão.
- O histórico completo permanece auditável; o contrato cancelado aparece na lista com o status "Cancelado".
- O cancelamento é irreversível (não há "descancelar"); um novo cadastro correto é outro contrato.
- Estorno de pagamento já feito (REVERSED) não muda; rejeitados e estornados anteriores ficam como estavam.

## Alternativas consideradas
- **Baixar como perda**: registra prejuízo e não devolve o Caixa; é o desfecho errado para cadastro errado.
- **Apagar o contrato**: viola a ADR-0006 e perde a trilha.
- **Estornar pagamento a pagamento pela tela**: não cobre o desembolso e deixa janela para parar no meio; a transação
  única resolve.
- **Permitir cancelar contrato com renovação/renegociação**: deixaria origem ou sucessor sem par; fica bloqueado até
  o Joel decidir.
