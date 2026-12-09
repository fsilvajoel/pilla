# RFC-007 — Desconto na quitação antecipada

| Campo | Valor |
|---|---|
| Status | Aprovado (09/12/2026) |
| Autor | Claude (tech lead) |
| Criado | 2026-12-09 |
| Implementa | [PRD-001](../prd/PRD-001-mvp-gestao-emprestimos.md) RF-24, RN-D01 a RN-D10, RN-C08 e RN-R05 (redação nova) |
| Gera ADRs | [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md) |
| Emenda | [RFC-002](RFC-002-motor-de-calculo-financeiro.md) §3.7 · [RFC-004](RFC-004-api-e-eventos.md) §3, §6, §7 · [RFC-005](RFC-005-modelo-fisico-banco.md) §5 |

> Aceita pelo Joel em 09/12/2026 (ADR-0024 Aceito, esta RFC Aprovado): pode ser implementada seguindo o plano do §5 ([AGENTS.md](../../AGENTS.md) §1.3).

---

## 1. Objetivo

Permitir que o ADMIN, ao registrar o pagamento que **quita** um contrato, conceda um desconto em reais sobre os
juros (e, se preciso, sobre os encargos), com motivo, sem tocar no principal, sem mexer no caixa e sem quebrar
estorno, conferência, eventos e indicadores existentes.

## 2. Contexto

Pedido do Joel (09/12/2026): "Adicionaremos a opção de desconto, onde inserimos quantos reais de desconto vamos
ofertar na quitação adiantada no pagamento. Em registrar pagamento vamos inserir um checkbox 'Dar desconto'. Se
selecionado, abre a caixa de texto com o form do valor do desconto e o submit; se não selecionado, mantém o componente
escondido."

Até aqui o PRD proibia desconto (RN-C08, RN-R05, §4 "Fora do MVP", decisão de 14/11). As decisões abaixo foram
aprovadas pelo Joel no plano de 09/12 e estão resumidas na [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md).

Notação: `T` = devido na data do pagamento (`payoffAmount(ref = paidAt)`: principal + juros em aberto, inclusive de
parcelas futuras, + encargos na data); `A` = valor pago em dinheiro (`amountCents`); `D` = desconto
(`discountCents`); teto = juros em aberto + encargos na data. Tudo em centavos inteiros (`bigint`), sem float
([ADR-0004](../adr/0004-dinheiro-em-centavos.md)).

## 3. Proposta

### 3.1 Regras (resumo; texto oficial no PRD, RN-D01 a RN-D10)

| Regra | Conteúdo |
|---|---|
| Só quitação total | `A + D = T` na data `paidAt`; parcial não tem desconto |
| Ordem do abatimento | juros das parcelas mais novas para as mais antigas (juros futuros primeiro); depois encargos, também da mais nova para a mais antiga; **nunca** principal |
| Teto | `D ≤ juros em aberto + encargos na data`; sem teto em % |
| Mínimos | `D ≥ 1` centavo quando informado; `A ≥ 1` centavo (perdão total é a baixa, RN-C19) |
| Motivo | obrigatório, 1 a 200 caracteres depois de `trim` |
| Quem | qualquer ADMIN; só canal `ADMIN`; portal nunca |
| Onde não vale | contrato DRAFT, WRITTEN_OFF (recuperação) e pagamento que leve reforço (ADR-0023) |
| Caixa | desconto não é dinheiro: não gera lançamento na tesouraria |
| Conferência | nasce PENDING_REVIEW; confirmação recalcula com o contrato travado e recusa se `A + D ≠ T` |
| Estorno | desfaz dinheiro e desconto juntos e reabre o contrato quitado (RN-R10) |

### 3.2 Cálculo (`packages/finance`, função pura nova)

Arquivo `packages/finance/src/discount.ts`, exportado no `index.ts`. Nomes no [glossário](../glossario.md).

```ts
/** Quanto do desconto abateu de cada componente de uma parcela (principal nunca). */
export interface DiscountAllocation {
  readonly installmentNumber: number;
  readonly lateCharges: Cents;
  readonly interest: Cents;
}

export interface DiscountedPayoff {
  readonly totalDue: Cents;          // T
  readonly maxDiscount: Cents;       // teto
  readonly payment: PaymentAllocation[];   // só dinheiro; soma = A
  readonly discount: DiscountAllocation[]; // soma = D
}

export class DiscountError extends Error {
  constructor(readonly code: "INVALID_DISCOUNT" | "DISCOUNT_REQUIRES_PAYOFF" | "DISCOUNT_EXCEEDS_LIMIT") {}
}

export function maxDiscount(installments, terms, ref): Cents;
export function allocatePayoffWithDiscount(amount: Cents, discount: Cents, installments, terms, ref): DiscountedPayoff;
```

Algoritmo de `allocatePayoffWithDiscount(A, D, parcelas, condições, ref)`:

1. `D ≤ 0` → `INVALID_DISCOUNT`; `A ≤ 0` → `AllocationError("INVALID_PAYMENT")` (como hoje).
2. `T = payoffAmount(parcelas, condições, ref)`; se `A + D ≠ T` → `DISCOUNT_REQUIRES_PAYOFF`.
3. `teto = maxDiscount(...) = Σ openInterest + Σ lateChargesAt(parcela, ref)`; se `D > teto` → `DISCOUNT_EXCEEDS_LIMIT`.
4. `cheio = allocatePayment(T, parcelas, condições, ref)`: a distribuição de quem pagasse tudo (todas as parcelas
   PAID, RN-R02).
5. `resto = D`. Parcelas de `cheio` da **mais nova para a mais antiga** (vencimento decrescente; empate, maior número
   primeiro): `desc.juros_i = min(resto, cheio_i.juros)`; `resto −= desc.juros_i`.
6. Ainda sobrando, mesma ordem: `desc.encargos_i = min(resto, cheio_i.encargos)`; `resto −= desc.encargos_i`. Ao fim,
   `resto = 0` (garantido pelo passo 3).
7. Parte paga por parcela e componente: `pago_i = cheio_i − desc_i` (principal: `pago.principal_i = cheio.principal_i`).
8. `payment` só lista parcelas com dinheiro > 0; `discount` só lista parcelas com desconto > 0; ambas com status
   `PAID` (toda parcela tocada fica paga).

Invariantes (teste de propriedade): `Σ payment = A`; `Σ discount = D`; para toda parcela e componente,
`payment + discount = cheio`; principal do desconto sempre 0; resultado em centavos inteiros. A função entra no teste
de mutação do `finance` com os mínimos atuais. Valor pago não é arredondado ao passo (RN-C03 não vale para dinheiro
real); o desconto também não.

`payoffAmount` continua igual (devido sem desconto). O desconto não é uma "cotação": é decidido pelo ADMIN.

### 3.3 Saldo, parcelas e quitação (`lending`)

- `ConfirmedAllocation` (`payments/infra/allocation-reader.ts`, exposta em `payments/public/confirmed-allocations.ts`)
  ganha `discountInterestCents` e `discountLateChargesCents` (somas das linhas `DISCOUNT` não estornadas). As somas
  atuais (`principalCents`, `interestCents`, `lateChargesCents`) continuam só dinheiro.
- Ponto único em `lending/application/loan-assessment.ts` (`openInstallmentOf`, usado por
  `openInstallmentsWithHistory` e `openInstallments`): `openInterest = juros da parcela − juros pagos − juros
  descontados`; o principal não muda. No histórico de encargos (`payments` de cada parcela), o desconto de um pagamento
  **soma-se ao dinheiro do mesmo pagamento** (mesma data): encargos pagos + encargos descontados, juros pagos + juros
  descontados. Sem isso, `lateChargesWithHistory` acharia encargos ainda devidos depois da quitação.
- `paidCents` do contrato continua só dinheiro. Detalhe do contrato (`GET /loans/{id}`) e portal ganham
  `discountCents` = Σ descontos confirmados e não estornados.
- Quitação: `paysOff` quando `saldo − A − D = 0` → `markLoanPaidOff`, como hoje (RN-C09).
- Estorno: `openPrincipalAndInterest` (payments-service) desconta as alocações não estornadas **dos dois tipos**;
  com a do pagamento estornado marcada, o contrato volta a ter saldo e reabre (RN-R10).

### 3.4 Pagamentos (`payments`)

**Registro (`POST /payments`)**, em ordem, antes de gravar:
1. Formato (400 `VALIDATION_FAILED`): `discountCents` inteiro ≥ 1 se presente; `discountReason` obrigatório se e só se
   houver `discountCents`.
2. `422 DISCOUNT_NOT_ALLOWED` se contrato DRAFT ou WRITTEN_OFF, ou se o pedido leva reforço (ADR-0023).
3. Status fechado continua `LOAN_CLOSED_FOR_PAYMENTS` (RN-R09).
4. `allocatePayoffWithDiscount` em `paidAt` com o estado atual: `DISCOUNT_REQUIRES_PAYOFF` ou
   `DISCOUNT_EXCEEDS_LIMIT` (422).
5. Grava em PENDING_REVIEW com `discount_cents` e `discount_reason`; auditoria `payment.registered` com
   `discountCents` e `discountReason` no snapshot.

Idempotência: `sameRequest` compara também `discountCents` (ausente = 0) e `discountReason`; diferente →
`409 IDEMPOTENCY_KEY_REUSED`.

**Confirmação (`POST /payments/{id}/confirm`)**: mesmas travas de hoje (pagamento, depois contrato `FOR UPDATE`).
Com desconto, repete os passos 2 e 4 com o estado travado; recusa desfaz tudo e o pagamento segue PENDING_REVIEW (o
ADMIN rejeita e registra de novo). Grava as linhas `PAYMENT` (dinheiro) e `DISCOUNT` (desconto), auditoria
`payment.confirmed` com os dois campos, `PaymentConfirmed`, `InstallmentPaid` de cada parcela tocada (inclusive a que
só recebeu desconto) e `markLoanPaidOff`.

**Estorno (`POST /payments/{id}/reverse`)**: `markAllocationsReversed` já marca todas as linhas do pagamento. O
evento `PaymentReversed` monta `allocations` **só com as linhas `kind = 'PAYMENT'`** e põe as `DISCOUNT` em
`discountAllocations`. **Risco**: sem esse filtro o `refine` (Σ allocations = amountCents) falha e o estorno quebra
com 500. Auditoria `payment.reversed` com os dois campos.

**Rejeição**: inalterada (sem alocação, sem efeito).

**Portal**: `notify` nunca grava desconto (o esquema não tem o campo e o banco recusa desconto fora do canal ADMIN).

### 3.5 Tesouraria

- `ledger-consumer` **não muda**: lança REPAYMENT/REVERSAL por componente a partir de `allocations`, que só têm
  dinheiro. Teste novo garante que não há lançamento de desconto.
- "Juros recebidos" e "encargos recebidos" já caem sozinhos (só dinheiro).
- `received-reader` soma `payments.amount_cents`: já é só dinheiro.
- Indicador novo (T5): `discountsGrantedCents` no `GET /treasury/summary` = Σ `discount_cents` dos pagamentos
  CONFIRMED não estornados com `paid_at` no mês do painel, lido por uma consulta pública de `payments`
  (`payments/public/discounts-granted.ts`), sem `treasury` ler tabela alheia ([ADR-0002](../adr/0002-monolito-modular.md)).

### 3.6 Banco (migração `payments/0005_payments_discount.sql`, só aditiva)

```sql
ALTER TABLE payments.payments
  ADD COLUMN discount_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN discount_reason text NULL,
  ADD CONSTRAINT payments_discount_cents_check CHECK (discount_cents >= 0),
  ADD CONSTRAINT payments_discount_reason_check CHECK (
    (discount_cents = 0 AND discount_reason IS NULL)
    OR (discount_cents > 0 AND discount_reason IS NOT NULL AND btrim(discount_reason) <> '')
  ),
  ADD CONSTRAINT payments_discount_channel_check CHECK (discount_cents = 0 OR channel = 'ADMIN');

ALTER TABLE payments.payment_allocations
  ADD COLUMN kind text NOT NULL DEFAULT 'PAYMENT',
  ADD CONSTRAINT payment_allocations_kind_check CHECK (kind IN ('PAYMENT', 'DISCOUNT')),
  ADD CONSTRAINT payment_allocations_discount_principal_check CHECK (kind = 'PAYMENT' OR principal_cents = 0);
```

Linhas existentes ficam `discount_cents = 0`, `kind = 'PAYMENT'`. Sem tabela nova. Gerar pelo drizzle-kit a partir
de `payments/infra/schema.ts` (nomes das restrições conforme o gerador).

### 3.7 API (detalhe em [RFC-004](RFC-004-api-e-eventos.md))

`POST /payments` (corpo):
```json
{
  "loanId": "…", "accountId": "…", "paidAt": "2027-02-01", "method": "PIX",
  "amountCents": 390000,
  "discountCents": 70000,
  "discountReason": "Quitação antecipada combinada com o cliente"
}
```

`POST /payments/allocation-preview` aceita `discountCents` opcional (sem motivo: prévia não grava). Resposta ganha:
`discountCents` (0 sem desconto), `discountAllocations: [{installmentNumber, dueDate, lateChargesCents,
interestCents}]` (vazio sem desconto), `totalDueCents` (`T`, nulo em DRAFT) e `maxDiscountCents` (teto, nulo em
DRAFT). As `allocations` e os `totals` continuam só dinheiro e somando `amountCents`.

`GET /loans/{id}/payoff-quote?date=` ganha `maxDiscountCents` (= `interestCents + lateChargesCents`).

Respostas de pagamento (`PaymentResponse`, item da lista e da conferência) ganham `discountCents` e
`discountReason` (nulo sem desconto). `GET /loans/{id}` e `GET /portal/loans/{id}` ganham `discountCents`
(o portal não recebe o motivo: é observação interna, RF-63).

Eventos (versão 1, campos opcionais, [RFC-004 §7](RFC-004-api-e-eventos.md)): `PaymentConfirmed` e
`PaymentReversed` ganham `discountCents?` e `discountAllocations?: [{installmentId, lateChargesCents,
interestCents}]`; `refine`: `Σ discountAllocations = discountCents` quando presentes, e o `refine` atual
(`Σ allocations = amountCents`) continua.

Erros novos (todos 422): `DISCOUNT_NOT_ALLOWED`, `DISCOUNT_REQUIRES_PAYOFF`, `DISCOUNT_EXCEEDS_LIMIT` (este com o
teto no `detail`: "O desconto não pode passar de R$ X (juros + encargos)."). Textos no arquivo de mensagens.

### 3.8 Telas (descrição; tela sem teste nesta fase)

**Registrar pagamento** (`/emprestimos/[id]/pagamento`):
- Depois de "Método", caixa de seleção **"Dar desconto"**, desmarcada; campos do desconto escondidos.
- Marcada, aparecem: **"Valor do desconto"** (campo de dinheiro com máscara de moeda, `MoneyField` do PR #41) e
  **"Motivo"**; o campo **"Valor"** passa a ser calculado e somente leitura: devido na data − desconto ("campo
  calculado não é digitado", PRD §9).
- Prévia: "Devido em dd/mm R$ T" · "Desconto − R$ D" · "A pagar R$ T−D" · "Saldo restante R$ 0,00 (quita o
  contrato)"; na tabela de alocação, coluna **"Desconto"** por parcela.
- Validações na tela: desconto > 0; desconto ≤ teto ("O desconto não pode passar de R$ X (juros + encargos)");
  motivo obrigatório. Mudar a data recalcula devido, teto e valor.
- Desmarcar limpa desconto e motivo e devolve o "Valor" à edição livre.
- Contrato DRAFT ou WRITTEN_OFF: a caixa não aparece.

**Outras telas:**
- Lista e conferência de pagamentos: "Desconto R$ D" no pagamento que tiver (com o motivo no detalhe do ADMIN).
- Detalhe do contrato: linha "Desconto concedido R$ D" quando houver.
- Quitação (`/emprestimos/[id]/quitacao`): botão **"Quitar com desconto"**, que abre o registro de pagamento com a
  caixa marcada e a data da cotação.
- Portal: "Desconto na quitação R$ D" no contrato quitado (o recibo é da v1.1).
- Caixa: cartão "Descontos concedidos" (receita que deixou de entrar no mês), T5.

### 3.9 Interações

- **Edição de contrato ativo** ([ADR-0022](../adr/0022-edicao-de-contrato-ativo-sem-pagamento.md), PR #39): só sem
  pagamento; pagamento com desconto é pagamento, então bloqueia a edição como qualquer outro.
- **Cancelamento** (feature paralela): mesmo raciocínio.
- **Juros mensais com reforço** (ADR-0023, PR de docs em andamento): o mesmo pagamento não leva reforço e desconto
  (`DISCOUNT_NOT_ALLOWED`); a feature do reforço vem **depois** desta e acrescenta a recusa do lado dela.
- **Renovação**: exige juros pagos (RN-C14); desconto não paga juros de renovação, porque só existe na quitação.

## 4. Casos de teste / critérios

Valores em centavos. Condições de atraso, quando não ditas: multa 2%, mora 1% a.m., carência 0, passo 500.

| # | Cenário | Esperado |
|---|---|---|
| D-01 | **Parcela única** 500.000 + juros 50.000 = 550.000, vence 15/01/2027; quitação em 05/01/2027 com `D = 20.000`, `A = 530.000` | `T = 550.000`, teto 50.000; desconto: parcela 1 juros 20.000; dinheiro: principal 500.000 + juros 30.000; contrato PAID_OFF; tesouraria REPAYMENT PRINCIPAL 500.000 e INTEREST 30.000, nada de 20.000 |
| D-02 | **Várias parcelas, juros futuros**: CA-01 (6 × 115.000; principal 83.333 ×5 + 83.335; juros 31.667 ×5 + 31.665; vencimentos 14/12/2026 a 14/05/2027), parcelas 1 e 2 pagas; quitação em 01/02/2027 com `D = 70.000`, `A = 390.000` | `T = 460.000`, teto 126.666; desconto (mais nova primeiro): P6 juros 31.665, P5 juros 31.667, P4 juros 6.668; dinheiro: P3 83.333 + 31.667, P4 83.333 + 24.999, P5 83.333, P6 83.335 (Σ 390.000); 4 `InstallmentPaid`; PAID_OFF |
| D-03 | D-02 com o teto exato `D = 126.666`, `A = 333.334` | aceito; dinheiro só principal (83.333 ×3 + 83.335) |
| D-04 | **Encargos**: parcela única 80.000 + juros 20.000 = 100.000, vence 10/01/2027; pagamento em 25/01/2027 (15 dias: multa 2.000 + mora 500 = 2.500, CA-05); `D = 21.000`, `A = 81.500` | `T = 102.500`, teto 22.500; desconto: juros 20.000 + encargos 1.000; dinheiro: encargos 1.500 + principal 80.000; tesouraria LATE_CHARGES 1.500 e PRINCIPAL 80.000 |
| D-05 | **Teto excedido**: D-04 com `D = 22.501`, `A = 79.999` | prévia, registro e confirmação: 422 `DISCOUNT_EXCEEDS_LIMIT`, `detail` com R$ 225,00; `D = 22.500`, `A = 80.000` é aceito (só principal) |
| D-06 | **Não quita**: D-02 com `A = 300.000`, `D = 70.000` | 422 `DISCOUNT_REQUIRES_PAYOFF` na prévia e no registro; nada gravado |
| D-07 | **Saldo mudou antes da confirmação**: D-02 registrado (PENDING_REVIEW); antes, outro pagamento de 115.000 em 30/01/2027 é registrado e confirmado (paga P3) | confirmar o do desconto: 422 `DISCOUNT_REQUIRES_PAYOFF` (`T` agora 345.000 ≠ 460.000), nada gravado, segue PENDING_REVIEW; rejeitar e registrar de novo com `T = 345.000` (teto 94.999) funciona |
| D-08 | **Estorno** do pagamento confirmado em D-02 | linhas `PAYMENT` e `DISCOUNT` com `reversed_at`; `PaymentReversed`: `amountCents 390.000`, `allocations` só dinheiro (Σ 390.000), `discountCents 70.000`, `discountAllocations` P4/P5/P6; tesouraria REVERSAL −333.334 PRINCIPAL e −56.666 INTEREST; contrato PAID_OFF → ACTIVE (`LoanReopened`); saldo em 01/02/2027 volta a 460.000 |
| D-09 | **Reforço + desconto** no mesmo pedido (campo do reforço definido na ADR-0023) | 422 `DISCOUNT_NOT_ALLOWED` |
| D-10 | Desconto em contrato WRITTEN_OFF ou DRAFT | 422 `DISCOUNT_NOT_ALLOWED`; linha `PORTAL` com `discount_cents > 0` é recusada pelo banco |
| D-11 | Validação: `discountCents` sem motivo; motivo sem `discountCents`; `discountCents = 0`; motivo só com espaços ou > 200 caracteres; `D = T` (`A = 0`) | 400 `VALIDATION_FAILED` |
| D-12 | Mesma `Idempotency-Key` com `discountCents` ou `discountReason` diferentes | 409 `IDEMPOTENCY_KEY_REUSED`; repetir igual devolve o mesmo pagamento |
| D-13 | Histórico de encargos depois de D-04 confirmado | `openPrincipal = openInterest = 0` e `lateChargesAt` = 0 em qualquer data posterior (desconto somado ao pagamento da mesma data) |
| D-14 | Painel e portal depois de D-01 | `interestReceivedCents` do mês = 30.000; `discountsGrantedCents` = 20.000; portal: PAID_OFF, `paidCents 530.000`, `discountCents 20.000`; detalhe do ADMIN: `paidCents 530.000`, `discountCents 20.000` |
| D-15 | Propriedade (finance) | para entradas válidas: Σ dinheiro = A, Σ desconto = D, dinheiro + desconto = alocação cheia por parcela e componente, principal do desconto = 0 |
| D-16 | Auditoria | `payment.registered`, `payment.confirmed` e `payment.reversed` com `discountCents` e `discountReason` |

## 5. Plano de implementação

ADR-0024 aceita e esta RFC aprovada em 09/12/2026. Ordem e dependências:

- **Antes de tudo**: PR #39 (edição de contrato ativo) mergeado e as tarefas de "encargos por parcela" concluídas
  (mexem em `lateChargesWithHistory` e em `loan-assessment.ts`).
- **T1 ∥ T2**; **T3** depois de T1 e T2; **T4** depois de T3 e da máscara de moeda (PR #41); **T5** depois de T3.
- A feature **"Juros mensais com reforço"** vem depois desta (soma a recusa D-09 do lado dela).
- **"Cancelar contrato"** pode correr em paralelo com T1 e T2 (toca `lending`, não os arquivos abaixo); T3 rebaseia
  sobre ela se ela entrar antes.

| Tarefa | Faz | Arquivos | Testes |
|---|---|---|---|
| **T1 finance** | `maxDiscount`, `allocatePayoffWithDiscount`, `DiscountError` (§3.2) | `packages/finance/src/discount.ts`, `discount.test.ts`, `index.ts`, `properties.test.ts` | D-01 a D-06, D-15 no nível da função; mutação nos mínimos do `finance` |
| **T2 schemas** | campos e erros (§3.7) | `packages/schemas/src/api/payments/create-payment.ts`, `allocation-preview.ts`, `payment-views.ts`, `pending-payments.ts`; `api/lending/payoff-quote.ts`, `loan-views.ts`, `api/access/portal-loans.ts`; `events/payment-confirmed.ts`, `payment-reversed.ts`; `api/problem.ts`; testes ao lado | aceitar/recusar formatos (D-11); `refine` dos eventos |
| **T3 API** | migração e regras (§3.3 a §3.6) | `apps/api/migrations/payments/0005_payments_discount.sql` (+ `meta`); `payments/infra/schema.ts`, `allocation-reader.ts`, `payment-repository.ts`; `payments/public/confirmed-allocations.ts`; `payments/application/preview-allocation.ts`, `payments-service.ts`; `lending/application/loan-assessment.ts` (cotação e detalhe), `loans-service.ts`, `portal-loans-service.ts`; mensagens em `packages/schemas/src/api/problem.ts` | HTTP: `payments-discount.http.test.ts` (D-01 a D-12, D-16), estorno em `payments-reverse.http.test.ts` (D-08), concorrência (D-07), `ledger-consumer.test.ts` (nada de desconto no ledger), `loan-assessment.test.ts` (D-13) |
| **T4 web** | telas do §3.8 (registro, lista/conferência, detalhe, quitação) | `apps/web/components/payment-form.tsx`, `lib/payment-draft.ts`, `lib/api/payments.ts`, `components/payments/payments-table.tsx`, `components/loans/loan-detail-view.tsx`, `components/loans/payoff-quote-view.tsx`, `app/(admin)/emprestimos/[id]/pagamento` | sem teste de tela nesta fase; lógica pura que surgir (ex.: valor = devido − desconto) em `lib/` com teste |
| **T5 indicador + portal** | `discountsGrantedCents` no resumo da tesouraria; "Desconto na quitação" no portal | `payments/public/discounts-granted.ts` (+ leitor em `infra`), `treasury/application/treasury-summary.ts`, `packages/schemas/src/api/treasury/treasury-summary.ts`, `apps/web/components/treasury/summary-cards.tsx`, `apps/web/components/portal/portal-balance-panel.tsx` | D-14 (HTTP do resumo e do portal) |

## 6. Alternativas consideradas

Ver [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md). Em especial: desconto como pagamento separado,
tabela própria, desconto em % e desconto em pagamento parcial.

## 7. Questões abertas

Decididas pelo Joel em 09/12/2026, no aceite desta RFC:

1. ~~Tamanho do motivo~~ → **decidido**: 1 a 200 caracteres depois de `trim`.
2. ~~Ordem dos encargos no desconto~~ → **decidido**: também da parcela mais nova para a mais antiga, depois dos juros.
3. Campo do reforço que dispara D-09: definido pela ADR-0023/RFC-006 (PR #44, em paralelo); a recusa vale para o campo que lá for aprovado.
4. ~~Indicador mensal~~ → **decidido**: mensal, pelo `paid_at` do mês do painel, como os juros recebidos; acumulado fica para depois.
5. ~~Numeração~~ → **resolvido**: a RFC-006 é a do reforço (PR #44); esta segue como RFC-007. A ADR-0022 vem do PR #39 e a ADR-0023 do PR #44; os links para elas só resolvem depois desses merges.
