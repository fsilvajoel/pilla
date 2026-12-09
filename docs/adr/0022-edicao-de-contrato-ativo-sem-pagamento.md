# ADR-0022 — Edição de contrato ativo sem pagamento (altera a 0006 e a 0008)

| Campo | Valor |
|---|---|
| Status | Aceito (09/12/2026) |
| Data | 2026-12-08 |
| Origem | Pedido do dono do produto (Joel, 08/12/2026): erro de digitação em contrato já ativado fica preso. Altera [PRD-001](../prd/PRD-001-mvp-gestao-emprestimos.md) RN-C06, [ADR-0006](0006-registros-imutaveis-e-auditoria.md) ("Contrato ATIVO não é editado") e [ADR-0008](0008-condicoes-congeladas-no-contrato.md) ("Ajustes por contrato são permitidos só em RASCUNHO"); [RFC-005](../rfc/RFC-005-modelo-fisico-banco.md) §4 (`installments` "fato imutável") |

## Contexto
Hoje só o rascunho é editável. Um contrato ativado com valor, taxa, data ou cliente digitados errado não tem conserto:
a única saída prevista (RN-C06) é renegociar, o que cria outro contrato e deixa o errado no histórico como se tivesse
existido. Enquanto nenhum dinheiro voltou (nenhum pagamento), o contrato ainda não tem história de recebimento e
refazê-lo é seguro, desde que o Caixa e a auditoria contem o que aconteceu.

## Decisão
- **Edição de contrato ativo** (`amend`, rota `POST /loans/{id}/amend` com `If-Match`): no contrato ACTIVE, o ADMIN
  muda os mesmos campos do rascunho (tipo, valor, taxa, parcelas, periodicidade, 1º vencimento, multa, mora,
  carência, observações) e também cliente (`personId`), data do desembolso e conta de desembolso. As parcelas são
  refeitas pelo `@pilla/finance` com as novas condições (mesmo cálculo da ativação, RN-C04 vale de novo).
- **Só pode** quando todas valem (função pura `amendBlockOf` em `lending/domain`), conferidas com o contrato travado
  (`SELECT … FOR UPDATE`) e a versão do `If-Match`:
  - status ACTIVE (rascunho usa o `PATCH`; quitado, cancelado, baixado, renovado e renegociado: bloqueado);
  - não veio de renovação/renegociação (`originLoanId` nulo) e não é origem de nenhum outro contrato (qualquer status,
    inclusive rascunho cancelado);
  - nenhum pagamento do contrato, **em qualquer status** (PENDING_REVIEW, CONFIRMED, REJECTED, REVERSED);
  - nenhuma cobrança Pix gerada no portal para o contrato.
  Bloqueado responde `422 LOAN_NOT_EDITABLE` com o motivo no `detail`. `GET /loans/{id}/amendment` diz à tela se pode
  e por quê (o mesmo `amendBlockOf`).
- **Caixa (ADR-0002, ADR-0003)**: lending não escreve em `treasury`. A edição grava no outbox, na mesma transação,
  dois eventos novos:
  - `LoanDisbursementReversed` (`loanId, accountId, principalCents, reversedAt`) com a conta e o valor **anteriores**:
    o consumidor `treasury-ledger` lança `REVERSAL`/`PRINCIPAL` de **+valor** (`source_type` LOAN), datado em
    `reversedAt` (dia da edição em Brasília, como o estorno de pagamento). Evento genérico de propósito: o
    cancelamento de contrato (tarefa futura) reusa o mesmo evento e o mesmo lançamento.
  - `LoanAmended` (`loanId, personId, accountId, principalCents, disbursedAt`) com os valores **novos**: o consumidor
    lança `DISBURSEMENT`/`PRINCIPAL` de **−valor** na data do desembolso, igual ao `LoanActivated`.
  Cada evento leva só os próprios números; nenhum consumidor lê o livro-caixa para decidir. Assim a soma não depende
  da ordem nem do atraso: ativação (−P0), 1ª edição (+P0, −P1), 2ª edição (+P1, −P2) somam −P2 em qualquer ordem
  de consumo. Reprocessar não duplica: `core.processed_events` (consumidor, evento) e
  `UNIQUE(source_event_id, component)` no livro-caixa; por isso são **dois** eventos (cada um tem um lançamento
  `PRINCIPAL`).
  Todo `amend` estorna e relança, mesmo se valor, conta e data não mudaram (correção de taxa, por exemplo): é mais
  simples de provar e o extrato mostra que o contrato foi refeito.
- **Parcelas**: as do cronograma antigo são apagadas e as novas inseridas (a `UNIQUE(loan_id, number)` não deixa
  conviver). Exceção consciente à "nenhuma exclusão física" (ADR-0006, RFC-005): sem pagamento não há alocação
  apontando para elas, e o cronograma antigo inteiro fica na auditoria.
- **Auditoria**: um registro `loan.amended` com antes e depois do contrato **e das parcelas**.
- **Corrida com pagamento**: o registro de pagamento pelo ADMIN passa a travar o contrato (`FOR UPDATE`) na transação
  que grava o pagamento, como já fazem o aviso do portal, a geração de cobrança Pix e a confirmação. Quem chega
  primeiro vence: ou a edição vê o pagamento e recusa, ou o pagamento é registrado sobre o contrato já editado.
- Sem migração.

## Consequências
- Erro de digitação em contrato sem pagamento se corrige no próprio contrato, sem renegociação.
- O extrato da conta mostra, para cada edição, um estorno e um novo desembolso do contrato.
- `monthLedgerTotals` (resumo do mês) soma `REVERSAL` só de INTEREST, LATE_CHARGES e RECOVERY: o estorno de desembolso
  (`PRINCIPAL`) não entra como recebimento.
- O que ficou bloqueado (contrato com qualquer pagamento ou cobrança Pix) continua só por renegociação (RN-C06).
- Lembretes da agenda do cliente (ADR-0019) e a ficha leem o cronograma na hora: refletem as parcelas novas.
- Aceita pelo Joel em 09/12/2026. Altera PRD RN-C06, ADR-0006 e ADR-0008 só no caso descrito (emendas de 09/12/2026
  registradas nelas).

## Alternativas consideradas
- **Renegociar sempre (RN-C06 atual)**: deixa o contrato errado no histórico e cria um segundo contrato para corrigir
  digitação.
- **Um só evento `LoanAmended` com valor anterior e novo**: dois lançamentos `PRINCIPAL` com o mesmo `source_event_id`
  quebram a chave de idempotência do livro-caixa; mudar a chave pediria migração.
- **Consumidor calcular o estorno lendo o livro-caixa** (estornar o que houver do contrato): depende da ordem; se a
  edição fosse consumida antes da ativação, o Caixa ficaria errado.
- **Parcelas com exclusão lógica**: pede migração e filtro em toda leitura de parcelas, para um cronograma que nunca
  recebeu dinheiro.
