# E10-F04: ativar com desembolso

Plano da feature. Cartões: E10-T07 (testes, claude) e E10-T08 (implementação, baidu, com Sonnet de reserva). Referências: PRD-001 RF-12, RFC-002 §3.4, RFC-004 §3, §6 e §7, ADR-0006, `docs/plano/E10.md` D6, D7, D8 e D11, RN-C03, RN-C04, RN-C05, RN-C16.

## Escopo

Entra:
- `POST /api/v1/loans/{id}/activate` (`activateLoanRequest`: `disbursedAt`, `accountId`; o `firstDueDate` vem gravado no DRAFT), com `If-Match`. Em uma transação:
  - checa a conta por `treasury/public`;
  - gera as parcelas por `@pilla/finance` (schedule);
  - grava `disbursed_at`, `account_id`, ACTIVE e `status_changed_at`;
  - escreve `LoanActivated` no `core.outbox`;
  - grava a auditoria.
- Contrato de RENEWAL ou RENEGOTIATION: a origem passa a RENEWED ou RENEGOTIATED na mesma transação, com o evento `LoanRenewed` ou `LoanRenegotiated`. Não há desembolso em dinheiro (D8).
- Datas em Brasília (D11).

Fora:
- Consumidores do outbox e lançamento no ledger (E12).
- RN-C10 (aviso de caixa insuficiente, sem bloqueio; decisão de 21/11), da E12.

## Critérios de aceite
- A1: a ativação responde 200 em ACTIVE, com `disbursed_at` e `account_id`.
- A2: as parcelas batem com o cronograma do CA-01 (T-14).
- A3: grava um `LoanActivated` válido no Zod de `packages/schemas/src/events`.
- A4: conta inexistente ou inativa dá 422 em `accountId`.
- A5: `firstDueDate` que não é posterior a `disbursedAt` dá 422 `FIRST_DUE_DATE_BEFORE_DISBURSEMENT`.
- A6: contrato fora de DRAFT dá 409 `LOAN_NOT_EDITABLE`, e versão errada dá 409 `VERSION_CONFLICT`. Nada é gravado na recusa.
- A7: na renovação, a origem vira RENEWED e o evento `LoanRenewed` é gravado.
- A8: origem que não está mais ACTIVE dá 409.

## Casos de teste
- C1 a C5: feliz (parcelas, outbox, auditoria, datas).
- C6 a C10: recusas, cada uma conferindo que não houve escrita.
- C11 a C13: renovação, renegociação e origem que já não está ACTIVE.

## Contrato

`POST /api/v1/loans/{id}/activate`, `If-Match`, corpo `activateLoanRequest` `{disbursedAt, accountId}`. Resposta 200 com o contrato ACTIVE. Eventos de `packages/schemas/src/events`: `LoanActivated`, e `LoanRenewed` ou `LoanRenegotiated` quando o DRAFT tem origem (D8). Cronograma só de `@pilla/finance` (schedule), com o `rounding_step` do contrato (RN-C03).

## Domínio das entradas

| Entrada | Aceito | Rejeitado | Erro | Fonte |
|---|---|---|---|---|
| `disbursedAt` | AAAA-MM-DD, padrão hoje em Brasília | formato inválido | 422 `VALIDATION_FAILED` | D11 |
| `accountId` | conta ativa | inexistente, inativa | 422 em `accountId` | RN-C05 |
| `firstDueDate` gravado | depois de `disbursedAt` | igual ou anterior | 422 `FIRST_DUE_DATE_BEFORE_DISBURSEMENT` | RN-C04 |
| `status` | DRAFT | os demais | 409 `LOAN_NOT_EDITABLE` | RN-C06 |
| `If-Match` | versão atual | outra | 409 `VERSION_CONFLICT` | D9 |

## Dependências

F01, F02 (conta ativa) e F03 (DRAFT). Destrava F05 e F06 (a renovação só fecha o ciclo aqui). Consumidor do outbox é da E12.

## Riscos

- Ativação de RENEWAL/RENEGOTIATION sem dinheiro (RN-C16, RN-C18) mas com `accountId` obrigatório no schema e no check do banco: ver `E10-pendencias-pm.md`, item 1 = DEC-E10-01.
- Duas ativações simultâneas: a versão (`If-Match`) e a transação evitam parcela duplicada.
- Falha ao gravar no outbox deve desfazer tudo (mesma transação).
