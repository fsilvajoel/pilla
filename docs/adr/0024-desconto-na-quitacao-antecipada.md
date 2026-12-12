# ADR-0024 — Desconto na quitação antecipada

| Campo | Valor |
|---|---|
| Status | Aceito (09/12/2026) |
| Data | 2026-12-09 |
| Origem | Pedido do Joel (09/12/2026); altera RN-C08 e RN-R05 do [PRD-001](../prd/PRD-001-mvp-gestao-emprestimos.md); detalhada na [RFC-007](../rfc/RFC-007-desconto-na-quitacao.md) |

## Contexto
O PRD-001 proibia desconto: quitação antecipada pelo saldo devedor integral (RN-C08), pagamento antes do vencimento
sem desconto (RN-R05) e "desconto em quitação antecipada" na lista "Fora do MVP" (decisão de 14/11/2026). Na prática o
gerenciador oferece um abatimento em reais a quem quita o contrato antes do prazo. Sem isso no sistema, o ADMIN teria
de registrar um pagamento menor que o saldo, e o contrato ficaria aberto com um resto que ninguém vai pagar, ou
recorrer à baixa como perda, que mistura perdão com inadimplência.

## Decisão
1. **Só na quitação total.** Na tela "Registrar pagamento" do ADMIN, um pagamento pode levar um desconto `D` em
   centavos. Vale só quando o valor pago `A` mais o desconto quita o contrato na data do pagamento: `A + D = T`, onde
   `T` é o devido na data (`payoffAmount`, principal + juros em aberto, inclusive futuros, + encargos). Pagamento
   parcial não tem desconto.
2. **Nunca o principal.** O desconto abate juros, das parcelas mais novas para as mais antigas (juros futuros
   primeiro), e só depois encargos, também da parcela mais nova para a mais antiga. Teto: `D ≤ juros em aberto +
   encargos na data`. Sem teto em %. `A ≥ 1 centavo`: perdão total é a baixa como perda (RN-C19).
3. **Motivo obrigatório** (texto curto) e **só no canal ADMIN**: qualquer ADMIN pode conceder (ADR-0007); o portal
   nunca concede.
4. **Fato do pagamento, sem tabela nova.** O desconto é gravado no próprio pagamento (`discount_cents`,
   `discount_reason`) e distribuído em linhas de alocação com `kind = 'DISCOUNT'`, ao lado das linhas `PAYMENT`
   (dinheiro). Saldo, parcelas e quitação passam a contar pago + desconto; o "total pago" continua só dinheiro
   (ADR-0005).
5. **Não entra no caixa.** A tesouraria só registra dinheiro: `PaymentConfirmed` e `PaymentReversed` continuam com
   `allocations` só de dinheiro (somando `amountCents`) e ganham os campos opcionais `discountCents` e
   `discountAllocations`, compatíveis (versão 1). O desconto aparece num indicador próprio, "Descontos concedidos".
6. **Mesmo fluxo de conferência.** O pagamento com desconto nasce PENDING_REVIEW. Na confirmação o devido é
   recalculado com o contrato travado; se `A + D` deixou de quitar (outro pagamento entrou antes), a confirmação é
   recusada (`422 DISCOUNT_REQUIRES_PAYOFF`) e o ADMIN rejeita e registra de novo.
7. **Estorno desfaz os dois.** Estornar o pagamento marca as linhas de dinheiro e de desconto e reabre o contrato
   quitado (RN-R10).
8. **Fora:** contrato DRAFT ou WRITTEN_OFF (recuperação), e o mesmo pagamento de um reforço (feature "Juros mensais
   com reforço", ADR-0023). Recusa: `422 DISCOUNT_NOT_ALLOWED`.

## Consequências
- O contrato quitado com desconto fica PAID_OFF sem resto, e o histórico mostra quanto foi abatido, por quem e por quê
  (auditoria).
- "Juros recebidos" continua correto sem mudança: o ledger só vê dinheiro.
- Toda leitura de alocação precisa saber do `kind`: o saldo soma os dois tipos; caixa, recebido por dia e eventos
  somam só `PAYMENT`. O risco principal é o estorno montar `PaymentReversed` com as linhas de desconto, o que quebraria
  a validação do evento; a RFC-007 exige o filtro e um teste.
- Quem implementa: `packages/finance` ganha uma função pura de desconto com teste de mutação; a migração
  `payments/0005` é só aditiva; a tela fica sem teste nesta fase (lógica no back).
- Edição de contrato ativo (ADR-0022) e cancelamento continuam coerentes: pagamento com desconto é pagamento.

## Alternativas consideradas
- **Desconto como pagamento separado (método "DESCONTO")**: entraria no caixa e no "recebido", exigiria filtros em
  todo lugar e permitiria desconto sem quitação.
- **Tabela própria de descontos**: duplicaria alocação e estorno; o desconto é parte do pagamento e morre com ele.
- **Desconto em %**: o pedido é em reais; o teto (juros + encargos) já protege o principal.
- **Desconto em pagamento parcial**: abre a porta a abatimentos sem fim e complica o saldo das parcelas restantes.
- **Abater do principal**: mistura perdão de capital com desconto; para isso existe a baixa (RN-C19).

## Situação da implementação (12/12/2026)
A decisão ainda não está implementada no worktree: as migrações `payments` terminam em `0004`, não há campos de
desconto no schema de pagamentos e os schemas de cotação/prévia ainda recusam `discountCents`
(`packages/schemas/src/api/lending/payoff-quote.test.ts` e `packages/schemas/src/api/payments/allocation-preview.test.ts`).
