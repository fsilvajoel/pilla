# RFC-006 — Juros mensais com reforço

| Campo | Valor |
|---|---|
| Status | Aprovado (09/12/2026) |
| Autor | Claude (tech lead) |
| Criado | 2026-12-09 |
| Implementa | [PRD-001](../prd/PRD-001-mvp-gestao-emprestimos.md) RF-05, RF-19, RF-25, RF-26, RF-51, RF-80, RF-81; RN-C21 a RN-C27; RN-R12 a RN-R17 |
| Altera | [RFC-002](RFC-002-motor-de-calculo-financeiro.md) §3.4, §3.6, §3.7 · [RFC-004](RFC-004-api-e-eventos.md) §3, §4, §6, §7 · [RFC-005](RFC-005-modelo-fisico-banco.md) §4, §5 |
| Gera ADRs | [ADR-0023](../adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md) |

---

## 1. Objetivo

Ativar a modalidade **só juros** (`INTEREST_ONLY`), que já existe no glossário, no PRD §4, na RFC-002 §3.4 e nas
restrições do banco, mas hoje não pode ser criada, com o nome de tela **"Juros mensais (com reforço)"**: o cliente paga
todo período um valor fixo; enquanto esse valor só cobre os juros, a dívida não diminui; o cliente pode dar **reforços**
(amortizações extras do principal) a qualquer momento, inclusive pelo portal.

## 2. Contexto

Pedido do Joel (09/12/2026). Caso real, com nome fictício: **Matheus** pega R$ 10.000,00 a 10% a.m. e paga
R$ 1.000,00 por mês. Os R$ 1.000,00 só cobrem os juros, todo mês. Se ele der um reforço de R$ 5.000,00, segue pagando
R$ 1.000,00 por mês, agora R$ 500,00 de juros e R$ 500,00 de amortização, até quitar.

Hoje:
- `loanTypeSchema` (`packages/schemas/src/api/lending/simulate-loan.ts`) só aceita `INSTALLMENT` e `SINGLE_PAYMENT`;
  `scheduleInputOf` (`apps/api/src/lending/application/loans-service.ts`) recusa ativar outra modalidade;
- `generateSchedule` (`packages/finance/src/schedule.ts`) já tem um ramo `INTEREST_ONLY` que devolve só os juros do
  primeiro período, sem parcela fixa nem amortização;
- o banco já aceita `type = 'INTEREST_ONLY'` com `installment_count` nulo.

Decisões do Joel (09/12/2026) que esta RFC detalha: base de juros escolhida **por contrato**, com as duas opções (§3.3);
reforço também **pelo portal** (§3.14).

## 3. Proposta

### 3.1 Condições do contrato (congeladas, [ADR-0008](../adr/0008-condicoes-congeladas-no-contrato.md))

Além das condições de hoje (principal, taxa ao mês, periodicidade, 1º vencimento, encargos, passo), o contrato
`INTEREST_ONLY` grava:

| Campo | Código | Regra |
|---|---|---|
| Parcela fixa | `fixedInstallmentCents` | `> 0` e `>=` juros do 1º período (§3.4). Igual aos juros = "só juros" puro (não amortiza). Não precisa ser múltiplo do passo. |
| Base de juros | `interestBase`: `CURRENT_BALANCE` \| `BASE_DEBT` | Rótulos: "Saldo atual (A)" e "Dívida base (B)". |
| Nº de parcelas | `installmentCount` | **nulo**: o contrato é aberto, sem data final. |

Mudar parcela fixa, taxa ou base depois de ativo = **renegociar** (RN-C06, RN-C27).

### 3.2 Períodos, vencimentos e gravação das parcelas

- Vencimento da parcela `k` = `generateDueDates(firstDueDate, frequency, k)[k − 1]`, sempre a partir da data original
  (RFC-002 §3.3).
- **Início do período** `k`: `k = 1` → data do desembolso; `k >= 2` → vencimento da parcela `k − 1`.
- A parcela `k` é **gravada** (linha em `lending.installments`) quando `hoje (Brasília) >= início do período k` e ainda
  há principal não parcelado (§3.3). A 1ª é gravada na ativação.
- O **juro da parcela é fixado na gravação**, com os pagamentos confirmados até aquele instante. Parcela gravada não
  muda ([ADR-0006](../adr/0006-registros-imutaveis-e-auditoria.md)). Por isso o reforço vale **a partir da primeira
  parcela gravada depois da confirmação**, sem pro rata (RN-C24).
- Quem grava: a função idempotente `ensureOpenEndedInstallments(loanId, today)` do módulo `lending` (§3.13), chamada na
  ativação, na confirmação de qualquer pagamento do contrato (antes de alocar) e por uma rotina periódica. Telas leem
  **só parcelas gravadas**; simulações e previsões são projeções calculadas na hora (§3.9).

### 3.3 Principal não parcelado, dívida base e base de juros

Todos calculados a partir de fatos ([ADR-0005](../adr/0005-valores-derivados.md)); nenhum vira coluna.

- **Reforço aplicado** `R` = soma de `principalCents` das alocações **sem parcela** (`installmentId` nulo), confirmadas
  e não estornadas, do contrato (§3.5).
- **Principal não parcelado** (`unscheduledPrincipal`) = `principal − Σ principal das parcelas gravadas − R`. É o
  principal que ainda não entrou em parcela nenhuma.
- **Dívida base** (`baseDebt`) = principal em aberto **logo depois do último reforço**: o principal não parcelado
  naquele instante, já descontados o reforço e a amortização das parcelas gravadas até ali (decisão do Joel, Q1). Sem
  reforço, é o principal do contrato. Entre um reforço e outro fica fixa: a amortização mensal ordinária não a reduz.
  Em fórmula, na gravação de uma parcela: `baseDebt = unscheduledPrincipal + Σ principal das parcelas gravadas depois
  do último reforço` (sem reforço, todas as parcelas, e o resultado é o principal). "Depois" usa a ordem do §3.13.
  > Interpretação adotada a partir da frase do Joel ("amortização e reforço podem ser a mesma coisa no fim das
  > contas"): no reforço, a amortização ordinária feita até ali conta como abatida, igual ao reforço. Interpretação
  > **aceita pelo Joel** em 09/12/2026.
- **Base de juros do período** (no instante da gravação da parcela):
  - **A — Saldo atual (`CURRENT_BALANCE`)**: `base = unscheduledPrincipal`. O juro cai a cada parcela, porque a
    amortização da parcela anterior já saiu do não parcelado.
  - **B — Dívida base (`BASE_DEBT`)**: `base = baseDebt`. O juro fica constante entre reforços; a amortização mensal
    ordinária não reduz o juro até o próximo reforço, quando a base é refeita com tudo que foi abatido (OE-27).
    Logo depois de um reforço, A e B cobram o mesmo juro na parcela seguinte.

Juros não pagos **não** entram na base (sem juro sobre juro): ficam na parcela, que vence e sofre multa e mora como
qualquer outra (RN-E01, inalterada).

### 3.4 Valores da parcela de cada período

Com `fator` = intervalo em meses, ou dias ÷ 30 (RN-C02) e `passo` = `roundingStep` do contrato (RN-C03):

```
juros_k        = roundToStep(simpleInterest(base_k, taxa, periodsFor(frequency, 1)), passo)
amortizacao_k  = min(parcelaFixa − juros_k, unscheduledPrincipal)
total_k        = juros_k + amortizacao_k
```

- Só os **juros** são arredondados ao passo (R$ 5); a amortização é a diferença em centavos; tudo em centavos inteiros
  (`bigint`, [ADR-0004](../adr/0004-dinheiro-em-centavos.md)).
- **Última parcela**: quando `parcelaFixa − juros_k >= unscheduledPrincipal`, a amortização é o que resta e o total fica
  **menor** que a parcela fixa. Depois dela o não parcelado é zero e nenhuma parcela nova é gravada.
- Se `unscheduledPrincipal = 0`, não se grava parcela.
- Juros do 1º período = `roundToStep(simpleInterest(principal, taxa, fator), passo)` (A e B coincidem). A parcela fixa
  tem de ser `>=` esse valor; como a base só cai, `parcelaFixa − juros_k >= 0` sempre.

### 3.5 Reforço e alocação

Tipo do pagamento: `PaymentKind` = `REGULAR` (padrão) \| `PREPAYMENT` (reforço). O reforço é um **pagamento normal**:
registro, conferência (`PENDING_REVIEW`), confirmação, estorno, auditoria, efeito só depois de confirmado (RN-R01).
Valor: qualquer valor `> 0` até o saldo devedor do contrato na data (RN-R03); sem mínimo de negócio. Só existe em
contrato `INTEREST_ONLY` (`PREPAYMENT_NOT_ALLOWED` nos demais).

Alocação em `INTEREST_ONLY`, na data do pagamento (`paidAt`), depois de `ensureOpenEndedInstallments`:

| Passo | `PREPAYMENT` | `REGULAR` |
|---|---|---|
| 1 | Parcelas gravadas com vencimento `<= paidAt`, mais antiga primeiro; em cada uma encargos → juros → principal (RN-R02) | Igual; se nenhuma parcela com vencimento `<= paidAt` estava em aberto, paga a parcela em aberto mais antiga ("parcela da vez") |
| 2 | O resto abate o **principal não parcelado**: uma alocação **sem parcela** (`installmentId` nulo, só principal) | Igual: é o **reforço automático**; a prévia (RF-23) avisa "R$ X vão abater o principal (reforço)" |
| 3 | Se ainda sobrar (o valor passou do não parcelado), as demais parcelas gravadas em aberto, mais antiga primeiro | Igual |
| 4 | Valor acima do saldo devedor total → `PAYMENT_EXCEEDS_BALANCE` | Igual |

O `kind` gravado é o informado; o efeito financeiro é dado pelas alocações. O pagamento que tem alocação sem parcela é,
para todas as regras de reforço (estorno, histórico, tesouraria), um reforço.

### 3.6 Saldo, situação, quitação e fim do contrato

- **Saldo devedor** (`INTEREST_ONLY`) = Σ (principal + juros em aberto das parcelas gravadas) + encargos(ref) +
  `unscheduledPrincipal`.
- **Situação**: igual a hoje (só parcelas gravadas vencem).
- **Quitação antecipada** (`payoffAmount`) = saldo devedor acima: inclui os juros só das parcelas já gravadas (a do
  período corrente) e **nenhum juro futuro**. Exceção ao RN-C08, documentada em RN-C26.
- **Fim**: o contrato vai para `PAID_OFF` quando o saldo devedor acima é zero, ou seja, não parcelado zero e nenhuma
  parcela em aberto (RN-C09, RN-C25).
- **Risco principal**: qualquer cálculo de saldo/quitação que ignore o não parcelado faria "só juros pagos" parecer
  contrato quitado. Todo lugar que hoje soma parcelas em aberto (lending `loan-assessment`, `portfolio-figures`,
  `mark-loan-paid-off`, portal, painel, baixa, renegociação) passa a usar a função única do §3.9 e tem teste do caso
  "pagou exatamente a parcela de só juros → continua ATIVO".

### 3.7 Estorno

- Estorno de pagamento sem alocação sem parcela: igual a hoje (RN-R07, RN-R10).
- Estorno de pagamento **com** alocação sem parcela (reforço explícito ou automático): **bloqueado** se existir parcela
  do contrato gravada depois da confirmação do pagamento (`created_at > confirmed_at`, na ordem do §3.13; a parcela
  já foi calculada com o juro menor). Erro
  `REVERSAL_BLOCKED_BY_LATER_INSTALLMENT`. Correção = ajuste justificado na tesouraria + renegociação, como no RN-R11.
- Estorno permitido marca também a alocação sem parcela como estornada; o não parcelado volta a subir.

### 3.8 Renovar, renegociar, baixar

- **Renovar** não existe nessa modalidade (a tela esconde o botão; a API recusa com `RENEWAL_NOT_ALLOWED_FOR_TYPE`):
  pagar os juros já é o comportamento normal do contrato.
- **Renegociar** passa a permitir escolher a modalidade do novo contrato (`INSTALLMENT`, `SINGLE_PAYMENT` ou
  `INTEREST_ONLY` com parcela fixa e base). `rolloverFigures` soma o principal não parcelado ao principal em aberto;
  o resto do RN-C17 não muda (juros vencidos e encargos capitalizados; juros de parcela ainda não vencida ficam fora).
  Também converte um parcelado comum em juros mensais (é o caminho para dar reforço num parcelado).
- **Baixar como perda**: `outstandingPrincipalCents` inclui o não parcelado.
- **Encargos**: inalterados (RN-E01 a RN-E03).

### 3.9 Funções puras (`packages/finance`, arquivo novo `open-ended.ts`)

Nomes conforme o [glossário](../glossario.md). Tipos existentes: `Cents`, `Bps`, `IsoDate`, `Frequency`,
`OpenInstallment`, `LateTerms`, `PaymentAllocation`, `ScheduledInstallment`.

```ts
export type InterestBase = "CURRENT_BALANCE" | "BASE_DEBT";
export type PaymentKind = "REGULAR" | "PREPAYMENT";

export interface OpenEndedTerms {
  readonly principal: Cents;
  readonly monthlyInterestRate: Bps;
  readonly fixedInstallment: Cents;
  readonly interestBase: InterestBase;
  readonly frequency: Frequency;
  readonly firstDueDate: IsoDate;
  readonly disbursementDate: IsoDate;
  readonly roundingStep: Cents;
}

/** Fatos já gravados: principal das parcelas gravadas e principal dos reforços (alocações sem parcela). */
export interface OpenEndedFacts {
  readonly scheduledPrincipal: readonly Cents[];
  readonly prepaidPrincipal: readonly Cents[];
  /** principal das parcelas gravadas depois do último reforço (sem reforço: todas), para `baseDebt` (§3.3). */
  readonly scheduledPrincipalSinceLastPrepayment: Cents;
}

export function unscheduledPrincipal(terms: OpenEndedTerms, facts: OpenEndedFacts): Cents;
export function baseDebt(terms: OpenEndedTerms, facts: OpenEndedFacts): Cents;
/** RN-C21: juros do 1º período; a parcela fixa não pode ser menor. */
export function firstPeriodInterest(terms: OpenEndedTerms): Cents;
/** Vencimento e início do período k (§3.2). */
export function openEndedDueDate(terms: OpenEndedTerms, number: number): IsoDate;
export function periodStart(terms: OpenEndedTerms, number: number): IsoDate;
/** RN-C23: a parcela `number` com os fatos atuais; null quando o não parcelado é zero. */
export function nextOpenEndedInstallment(
  terms: OpenEndedTerms,
  facts: OpenEndedFacts,
  number: number,
): ScheduledInstallment | null;
/** Parcelas que `ensureOpenEndedInstallments` deve gravar em `today` (podem ser várias, se a rotina atrasou). */
export function dueOpenEndedInstallments(
  terms: OpenEndedTerms,
  facts: OpenEndedFacts,
  generatedCount: number,
  today: IsoDate,
): ScheduledInstallment[];

/** Projeção (simulador, previsão, cotação de reforço). Para em `maxPeriods` (padrão 360). */
export interface OpenEndedProjection {
  readonly installments: readonly ScheduledInstallment[];
  readonly endless: boolean; // parcela fixa = juros: nunca termina sem reforço
  readonly truncated: boolean; // passou de maxPeriods
  readonly payoffDate: IsoDate | null;
  readonly totalInterest: Cents | null;
}
export function projectOpenEnded(
  terms: OpenEndedTerms,
  facts: OpenEndedFacts,
  fromNumber: number,
  maxPeriods?: number,
): OpenEndedProjection;

/** RN-R13/RN-R14 (§3.5). Erro AllocationError("PAYMENT_EXCEEDS_BALANCE") acima do saldo. */
export interface OpenEndedAllocation {
  readonly allocations: readonly PaymentAllocation[]; // por parcela
  readonly prepaymentPrincipal: Cents; // alocação sem parcela
}
export function allocateOpenEndedPayment(input: {
  readonly amount: Cents;
  readonly kind: PaymentKind;
  readonly installments: readonly OpenInstallment[];
  readonly unscheduledPrincipal: Cents;
  readonly lateTerms: LateTerms;
  readonly paidAt: IsoDate;
}): OpenEndedAllocation;

/** RN-C25/RN-C26: saldo e quitação (iguais nessa modalidade). */
export function openEndedBalance(
  installments: readonly OpenInstallment[],
  unscheduled: Cents,
  lateTerms: LateTerms,
  ref: IsoDate,
): Cents;

/** RF-26: antes e depois de um reforço de `amount` em `date`. */
export interface PrepaymentQuote {
  readonly allocation: OpenEndedAllocation;
  readonly effectiveFromDueDate: IsoDate | null; // 1ª parcela com o juro novo
  readonly before: OpenEndedSummary;
  readonly after: OpenEndedSummary;
}
export interface OpenEndedSummary {
  readonly unscheduledPrincipal: Cents;
  readonly nextInterest: Cents;
  readonly nextAmortization: Cents;
  readonly remainingInstallments: number | null; // null = sem fim
  readonly payoffDate: IsoDate | null;
  readonly futureInterest: Cents | null;
}
export function prepaymentQuote(input: {
  readonly terms: OpenEndedTerms;
  readonly facts: OpenEndedFacts;
  readonly generatedCount: number;
  readonly installments: readonly OpenInstallment[];
  readonly lateTerms: LateTerms;
  readonly amount: Cents;
  readonly date: IsoDate;
}): PrepaymentQuote;
/** Atalho "quitar em N parcelas": menor reforço, arredondado para cima ao passo, que termina em até N parcelas. */
export function prepaymentToFinishIn(terms: OpenEndedTerms, facts: OpenEndedFacts, fromNumber: number, periods: number): Cents;
```

`generateSchedule` deixa de ter o ramo `INTEREST_ONLY` (quem gera é `nextOpenEndedInstallment`); `outstandingBalance`,
`payoffAmount` e `allocatePayment` ficam como estão para as outras modalidades.

### 3.10 API (detalhe das emendas na RFC-004)

| Método e rota | Mudança | RF/RN |
|---|---|---|
| `POST /loans/simulate` | aceita `type: "INTEREST_ONLY"` com `fixedInstallmentCents` e sem `installmentCount`; resposta traz `openEnded: { firstPeriodInterestCents, projections: { CURRENT_BALANCE, BASE_DEBT } }`, cada projeção com `installments`, `installmentCount \| null`, `totalInterestCents \| null`, `payoffDate \| null`, `endless`, `truncated` (A e B lado a lado) | RF-10, RF-19 |
| `POST /loans` · `PATCH /loans/{id}` | `INTEREST_ONLY` exige `fixedInstallmentCents` e `interestBase`; recusa parcela fixa menor que os juros do 1º período (`FIXED_INSTALLMENT_BELOW_INTEREST`) | RF-11, RF-19, RN-C21 |
| `POST /loans/{id}/activate` | grava só a 1ª parcela (`ensureOpenEndedInstallments`) | RF-12, RN-C24 |
| `GET /loans/{id}` | bloco `openEnded`: `fixedInstallmentCents`, `interestBase`, `unscheduledPrincipalCents`, `baseDebtCents`, `nextDueDate`, `nextInterestCents`, `nextAmortizationCents`, `projectedPayoffDate`, `interestReceivedCents`, `prepayments: [{ paymentId, paidAt, amountCents, principalCents, interestBeforeCents, interestAfterCents, effectiveFromDueDate }]` | RF-18, RF-25 |
| `GET /loans/{id}/prepayment-quote?amountCents=&date=` (novo) | `PrepaymentQuote` (§3.9) + atalhos `{ halfCents, payoffCents, finishIn6Cents, finishIn12Cents }`; não grava | RF-26 |
| `GET /loans/{id}/payoff-quote?date=` | em `INTEREST_ONLY` usa `openEndedBalance` | RF-15, RN-C26 |
| `POST /loans/{id}/renew` | `RENEWAL_NOT_ALLOWED_FOR_TYPE` em `INTEREST_ONLY` | RN-C27 |
| `POST /loans/{id}/renegotiate` | aceita `type` e, em `INTEREST_ONLY`, `fixedInstallmentCents` e `interestBase`; principal inclui o não parcelado | RF-14, RN-C27 |
| `POST /payments/allocation-preview` | aceita `kind`; resposta ganha `prepaymentPrincipalCents` e `autoPrepayment: boolean` | RF-23, RN-R14 |
| `POST /payments` | aceita `kind` (`REGULAR` padrão); `PREPAYMENT` fora de `INTEREST_ONLY` → `PREPAYMENT_NOT_ALLOWED` | RF-20, RF-25, RN-R12 |
| `POST /payments/{id}/reverse` | `REVERSAL_BLOCKED_BY_LATER_INSTALLMENT` (§3.7) | RF-22, RN-R15 |
| `GET /dashboard/portfolio` | bloco `openEnded: { loanCount, recurringInterestCents, prepaymentsThisMonth: { count, amountCents }, interestOnlyWithoutPrepayment: [{ loanId, loanNumber, personId, monthsSinceLastPrepayment }] }` | RF-51 |
| Portal | §3.14 | RF-80, RF-81 |

Erros novos (§6 da RFC-004): `FIXED_INSTALLMENT_BELOW_INTEREST` (422), `PREPAYMENT_NOT_ALLOWED` (422),
`REVERSAL_BLOCKED_BY_LATER_INSTALLMENT` (422), `RENEWAL_NOT_ALLOWED_FOR_TYPE` (422),
`PREPAYMENT_AMOUNT_OUT_OF_RANGE` (422, portal).

### 3.11 Eventos

- `PaymentConfirmed` (v1) ganha `prepaymentPrincipalCents?` (inteiro `> 0`, **omitido quando zero**). Regra nova:
  `Σ alocações + (prepaymentPrincipalCents ?? 0) = amountCents`; a lista `allocations` pode ser vazia quando todo o
  valor foi reforço.
- `PaymentReversed` (v1) ganha o mesmo campo, espelhando o pagamento estornado.
- `treasury` (`ledger-consumer`) soma `prepaymentPrincipalCents` ao componente `PRINCIPAL` do `REPAYMENT` (e do
  `REVERSAL`, com sinal negativo). `lending` usa o evento como hoje (verifica quitação com o saldo do §3.6).
- **Compatibilidade**: fica na v1 porque o campo é opcional e omitido quando zero. Eventos antigos ainda no outbox no
  deploy (sem o campo) são lidos pelo consumidor novo como zero. Payload com o campo só nasce de reforço, que não existe
  antes do deploy; se uma instância antiga ainda estiver de pé, o parser estrito dela recusa o evento, o outbox registra
  a falha e reenvia (attempts) até a instância nova consumir. Sem v2 em paralelo.

### 3.12 Banco (migrações só para frente, RFC-005 §8)

`lending` (uma migração):
- `loans.fixed_installment_cents bigint null`, `loans.interest_base text null`;
- `CHECK (fixed_installment_cents IS NULL OR fixed_installment_cents > 0)`;
- `CHECK (interest_base IS NULL OR interest_base IN ('CURRENT_BALANCE', 'BASE_DEBT'))`;
- `CHECK ((type = 'INTEREST_ONLY') = (fixed_installment_cents IS NOT NULL AND interest_base IS NOT NULL))`;
- `installments` sem mudança de coluna (já tem `UNIQUE (loan_id, number)` e `created_at`); o comentário passa a dizer
  "gravada por período em `INTEREST_ONLY`". `created_at` passa a ser preenchido com `clock_timestamp()` depois da
  trava do contrato (§3.13); o mesmo vale para `payments.confirmed_at`.

`payments` (uma migração):
- `payments.kind text not null default 'REGULAR'`, `CHECK (kind IN ('REGULAR', 'PREPAYMENT'))`;
- `payment_allocations.installment_id` passa a aceitar nulo, com
  `CHECK (installment_id IS NOT NULL OR (kind = 'PAYMENT' AND late_charges_cents = 0 AND interest_cents = 0 AND principal_cents > 0))`
  (`kind` da alocação vem da RFC-007);
  índice `(loan_id) WHERE installment_id IS NULL AND reversed_at IS NULL`;
- `pix_charges.option` aceita `'PREPAYMENT'` (troca do `CHECK`).

Dados existentes: nenhum contrato `INTEREST_ONLY` em produção (a criação era recusada), então os `CHECK` valem sem
backfill; a migração confere isso e falha se houver.

### 3.13 Rotina periódica

- `ensureOpenEndedInstallments(loanId, today)` em `lending` (exposta em `lending/public` para `payments` chamar na
  confirmação, na mesma transação): trava a linha do contrato (`SELECT … FOR UPDATE`), lê parcelas gravadas e reforços
  confirmados (`payments/public`), chama `dueOpenEndedInstallments` e insere as que faltam. `UNIQUE (loan_id, number)`
  e o `FOR UPDATE` impedem duplicar; chamar duas vezes não grava nada a mais.
- `OpenEndedInstallmentsPoller` (`lending/infra`, no molde do `OutboxPoller`): ao subir a aplicação e a cada
  10 minutos, sem sobrepor rodadas, chama a função para cada contrato `ACTIVE` `INTEREST_ONLY`. Falha de um contrato é
  registrada em log e não para os demais.
- **Ordem no tempo** (usada pela dívida base, §3.3, e pelo bloqueio de estorno, §3.7): quem grava parcela
  (`ensureOpenEndedInstallments`) e quem confirma pagamento do contrato trava antes a linha do contrato
  (`FOR UPDATE`) e só então toma o instante com `clock_timestamp()` do banco, gravado em `installments.created_at` e
  `payments.confirmed_at`. Como todos os escritores do contrato passam pela mesma trava, esses instantes seguem a ordem
  real. As parcelas gravadas na própria confirmação (antes de alocar) recebem instante anterior ao `confirmed_at`.
- Ordem na confirmação de pagamento: `ensureOpenEndedInstallments` (com o estado anterior ao pagamento) → alocar →
  gravar alocações → publicar evento. Assim um reforço nunca muda uma parcela cujo período já começou.

### 3.14 Reforço pelo portal (decisão do Joel, 09/12/2026)

Altera os itens 1 e 3 da [ADR-0018](../adr/0018-cobranca-pix-no-portal.md) e o "fora: pagar valor livre" da E18
(registrado na [ADR-0023](../adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md)).

Fluxo:
1. No detalhe de um contrato `INTEREST_ONLY` ativo, o cliente toca **"Dar um reforço"**, digita um valor e vê a
   simulação "se eu abater X": `GET /portal/loans/{id}/prepayment-quote?amountCents=` (data = hoje no servidor; mesma
   `prepaymentQuote`, DTO do portal sem dados internos): quanto vai para parcela vencida, quanto abate a dívida, juros
   por mês antes/depois, parcelas restantes e quitação prevista, e "vale a partir da parcela de dd/mm".
2. Gera o Pix: `POST /portal/loans/{id}/pix-charges` `{ option: "PREPAYMENT", amountCents }`. O servidor valida
   `amountCents` entre o **mínimo técnico** (1 centavo, o BR Code exige valor maior que zero) e o valor de quitação do
   dia (`PREPAYMENT_AMOUNT_OUT_OF_RANGE`); só nessa opção o valor vem do navegador. As outras opções continuam com valor
   só do servidor.
3. A cobrança fica em `pix_charges` com `option = 'PREPAYMENT'`; mesma regra do dia e do índice da cobrança.
4. "Já paguei": `POST /portal/pix-charges/{id}/notify` cria pagamento `PENDING_REVIEW`, `method PIX`, `channel PORTAL`,
   **`kind PREPAYMENT`**. Não muda nada até o ADMIN confirmar (RF-21); na confirmação vale a alocação do §3.5 na data
   do pagamento.
5. Limites de hoje valem juntos com os pagamentos de parcela: **um** aviso pendente por contrato e três por pessoa por
   dia.
6. `GET /portal/loans/{id}/pix` ganha `prepayment: { minCents, maxCents } | null` (nulo fora de `INTEREST_ONLY`).
7. `GET /portal/loans/{id}` ganha, em `INTEREST_ONLY`: parcela fixa, dívida (saldo devedor do §3.6), principal não
   parcelado, juros e amortização da próxima parcela, quitação prevista e lista de reforços (data, valor, juros antes →
   depois). Sem `interestBase` técnico: o portal mostra "Juros sobre o saldo atual" ou "Juros sobre a dívida base".

Riscos: quem souber o CPF pode gerar avisos falsos de reforço (L-08); o dano continua limitado pela conferência manual
e pelos limites do item 5. Um cliente pode avisar um reforço e não pagar: o ADMIN rejeita (`reject`). O valor livre
aumenta a chance de pagamento com valor diferente do aviso: o ADMIN confirma o valor real (já é assim). Atraso na
conferência adia o efeito (Q2).

### 3.15 Painel do ADMIN (só descrição; tela sem teste nesta fase)

- **Detalhe do contrato**: botões "Registrar pagamento", "Registrar reforço", "Simular reforço", "Cotação de quitação",
  "Renegociar", "Baixar" ("Renovar" escondido).
- **Cartão "Juros mensais"**: principal em aberto, parcela fixa, composição da próxima parcela (juros/amortização),
  próximo vencimento, quitação prevista (ou "sem fim: só juros"), juros já recebidos, base de juros (A ou B).
- **Histórico de reforços**: uma linha por reforço, ex.: "25/01 R$ 5.000 → juros 1.000 → 500 a partir de 10/03".
- **Formulário de reforço**: atalhos [1.000] [2.000] [5.000] [Metade] [Quitar tudo] [Quitar em 6 meses → R$ X]
  [Quitar em 12 meses → R$ Y] (valores da `prepayment-quote`); tabela antes/depois (principal, juros/mês,
  amortização/mês, parcelas restantes, data de quitação, juros futuros); avisos "a parcela vencida de dd/mm é paga
  primeiro (R$ Z)" e "vale a partir da parcela de dd/mm".
- **Registrar pagamento**: se o valor passa da parcela da vez, aviso "R$ X vão abater o principal (reforço)".
- **Novo contrato**: modalidade "Juros mensais (com reforço)", campo parcela fixa (sugestão = juros do 1º período),
  escolha da base A/B e simulação A e B lado a lado (parcelas, juros totais, data de quitação).
- **Home**: "Juros recorrentes/mês (N contratos)", "Reforços no mês" e lista "só juros há mais de 6 meses sem reforço".
- **Ficha da pessoa**: selo "juros mensais" nos contratos dessa modalidade.
- **Portal**: parcela, dívida, quitação prevista, lista de reforços e botão de reforço (§3.14).

### 3.16 Emendas feitas nos outros documentos

| Documento | Seções | O quê |
|---|---|---|
| RFC-002 | §3.4, §3.6, §3.7 | linha `SO_JUROS` aponta para esta RFC; alocação com passo do principal não parcelado; saldo e quitação com não parcelado |
| RFC-004 | §3, §4, §6, §7 | rotas e campos do §3.10, portal do §3.14, erros novos, campo novo nos eventos |
| RFC-005 | §4, §5 | colunas e `CHECK` do §3.12 |
| PRD-001 | §4, §5, §6, §8, §10 | RF e RN novos, RN-C08/RN-R03/RN-A02/RN-A04 ajustados, CA-14 a CA-21, decisões |
| Glossário | entidades, enums, funções | termos do §3.1, §3.3, §3.5 e §3.9 |

## 4. Casos de teste / critérios

Base dos casos, salvo indicação: mensal, taxa 10% (`1000` bps), passo 500, multa 2%, mora 1% a.m., carência 0,
desembolso 10/12/2026, 1º vencimento 10/01/2027 (vencimentos no dia 10). Valores em centavos.

### 4.1 Cronogramas A e B (principal 500.000, parcela fixa 100.000)

| k | A: base | A: juros | A: amort. | A: total | A: não parcelado depois | B: base | B: juros | B: amort. | B: total | B: não parcelado depois |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 500.000 | 50.000 | 50.000 | 100.000 | 450.000 | 500.000 | 50.000 | 50.000 | 100.000 | 450.000 |
| 2 | 450.000 | 45.000 | 55.000 | 100.000 | 395.000 | 500.000 | 50.000 | 50.000 | 100.000 | 400.000 |
| 3 | 395.000 | 39.500 | 60.500 | 100.000 | 334.500 | 500.000 | 50.000 | 50.000 | 100.000 | 350.000 |
| 4 | 334.500 | 33.500 (33.450) | 66.500 | 100.000 | 268.000 | 500.000 | 50.000 | 50.000 | 100.000 | 300.000 |
| 5 | 268.000 | 27.000 (26.800) | 73.000 | 100.000 | 195.000 | 500.000 | 50.000 | 50.000 | 100.000 | 250.000 |
| 6 | 195.000 | 19.500 | 80.500 | 100.000 | 114.500 | 500.000 | 50.000 | 50.000 | 100.000 | 200.000 |
| 7 | 114.500 | 11.500 (11.450) | 88.500 | 100.000 | 26.000 | 500.000 | 50.000 | 50.000 | 100.000 | 150.000 |
| 8 | 26.000 | 2.500 (2.600) | 26.000 | **28.500** | 0 | 500.000 | 50.000 | 50.000 | 100.000 | 100.000 |
| 9 | | | | | | 500.000 | 50.000 | 50.000 | 100.000 | 50.000 |
| 10 | | | | | | 500.000 | 50.000 | 50.000 | 100.000 | 0 |
| Σ | | **228.500** | 500.000 | 728.500 | | | **500.000** | 500.000 | 1.000.000 | |

Entre parênteses, o juro exato antes do arredondamento ao passo. A quita em 8 parcelas (última de R$ 285,00) com
R$ 2.285,00 de juros; B quita em 10 parcelas com R$ 5.000,00 de juros.

### 4.2 Casos

| # | Cenário | Esperado |
|---|---|---|
| OE-01 | Matheus: principal 1.000.000, parcela fixa 100.000, A ou B; ativação 10/12/2026 | grava só a parcela 1 (10/01/2027): juros 100.000, amort. 0, total 100.000; não parcelado 1.000.000 |
| OE-02 | OE-01; parcela 1 paga em 10/01 (`REGULAR` 100.000) | parcela 2 (10/02) gravada em 10/01 antes de alocar, juros 100.000; saldo = 100.000 + 1.000.000; contrato **continua ACTIVE** (risco do §3.6) |
| OE-03 | OE-02; reforço `PREPAYMENT` 500.000 em 25/01, confirmado em 25/01 | alocação sem parcela 500.000; parcela 2 mantém 100.000 de juros; não parcelado 500.000, dívida base 500.000; `effectiveFromDueDate` = 10/03 |
| OE-04 | OE-03, A; rotina em 10/02 e meses seguintes | parcela 3 (10/03): 50.000 + 50.000; depois 45.000/55.000, 39.500/60.500, 33.500/66.500, 27.000/73.000, 19.500/80.500, 11.500/88.500 e a 10ª (10/10/2027) 2.500 + 26.000 = 28.500; juros do contrato = 100.000 + 100.000 + 228.500 |
| OE-05 | OE-03, B | parcelas 3 a 12 (10/03 a 10/12/2027) de 50.000 + 50.000; juros do contrato = 200.000 + 500.000 |
| OE-06 | OE-02 sem pagar a parcela 2 (10/02); em 25/02 `PREPAYMENT` 600.000 (parcela 3 gravada em 10/02 com juros 100.000) | parcela 2: encargos 2.500 (multa 2.000 + mora 500), juros 100.000 → PAGA; sobra 497.500 sem parcela; não parcelado 502.500; parcela 4 (10/04, gravada em 10/03): juros exatos 50.250 → **50.500** (empate sobe, RN-C03), amort. 49.500, em A e em B |
| OE-07 | OE-01, em 10/01 `REGULAR` 150.000 | parcela 1 PAGA; 50.000 sem parcela (reforço automático; prévia com `autoPrepayment = true`); parcela 2 já gravada fica 100.000; parcela 3: juros 95.000, amort. 5.000 (A e B) |
| OE-08 | OE-02, em 25/01 `REGULAR` 150.000 (nada vencido) | paga a parcela da vez (2) 100.000; 50.000 sem parcela |
| OE-09 | OE-03 com o reforço confirmado em 10/02 (antes ou depois de a rotina rodar nesse dia) | a confirmação grava a parcela 3 antes de alocar: juros 100.000; efeito a partir da parcela 4 (10/04); a prévia mostra "vale a partir de 10/04" |
| OE-10 | B, principal 500.000, parcela fixa 120.000 | 7 parcelas de 50.000 + 70.000 e a 8ª de 50.000 + 10.000 = 60.000 (na B a última mantém o juro cheio) |
| OE-11 | A, principal 500.000, parcela fixa 100.000, 1ª paga em 10/01; cotação de quitação em 20/01 | parcela 2 em aberto 100.000 (45.000 + 55.000) + não parcelado 395.000 = **495.000**; nenhum juro futuro (RN-C26) |
| OE-12 | OE-11, pagamento de 495.000 em 20/01 | parcela 2 PAGA, 395.000 sem parcela; saldo zero → `PAID_OFF`; nenhuma parcela nova |
| OE-13 | OE-03; estorno do reforço em 30/01 | permitido; alocação sem parcela estornada; não parcelado volta a 1.000.000; `PaymentReversed.prepaymentPrincipalCents = 500.000`; tesouraria `REVERSAL` `PRINCIPAL` −500.000 |
| OE-14 | OE-03; estorno do reforço em 15/02 (parcela 3 gravada em 10/02) | `REVERSAL_BLOCKED_BY_LATER_INSTALLMENT` |
| OE-15 | Criar com principal 1.000.000, parcela fixa 90.000 | `FIXED_INSTALLMENT_BELOW_INTEREST`; com 100.000 cria (só juros) |
| OE-16 | A cada 7 dias, principal 100.000, parcela fixa 10.000 | juros exatos 2.333 → 2.500; amort. 7.500 |
| OE-17 | `PREPAYMENT` em contrato `INSTALLMENT` | `PREPAYMENT_NOT_ALLOWED` |
| OE-18 | Valor acima do saldo de OE-11 (495.001 em 20/01) | `PAYMENT_EXCEEDS_BALANCE` |
| OE-19 | `PaymentConfirmed` de OE-03 | `allocations: []`, `prepaymentPrincipalCents: 500000`, `amountCents: 500000`; evento de pagamento sem reforço não tem o campo |
| OE-20 | `ensureOpenEndedInstallments` duas vezes em 10/02, ou em paralelo | uma parcela 3 só |
| OE-21 | Rotina parada de 10/02 a 15/04 em OE-05 | em 15/04 grava as parcelas 3, 4 e 5 de uma vez, cada uma com o não parcelado vigente |
| OE-22 | Atalhos "quitar em N" do Matheus em 25/01 (não parcelado 1.000.000; contagem a partir da 1ª parcela afetada) | A: 6 → 564.500, 12 → 318.500; B: 6 → 625.000, 12 → 454.000 |
| OE-23 | `projectOpenEnded` com parcela fixa = juros | `endless = true`, sem data de quitação |
| OE-24 | OE-04 com a parcela 2 (10/02) sem pagar; renegociar em 15/02 (parcela 3 gravada em 10/02: 50.000 + 50.000) | `rolloverFigures`: principal em aberto das parcelas 50.000 + não parcelado 450.000 + juros vencidos 100.000 + encargos 2.000 (multa 2.000 + mora 167 → passo) = novo principal **602.000**, capitalizado 102.000 (RN-C17); juros da parcela 3, não vencidos, ficam de fora como hoje |
| OE-25 | Renovar contrato `INTEREST_ONLY` | `RENEWAL_NOT_ALLOWED_FOR_TYPE` |
| OE-26 | Portal: `PREPAYMENT` com `amountCents` 0 ou acima da quitação do dia | `PREPAYMENT_AMOUNT_OUT_OF_RANGE`; dentro da faixa gera cobrança; aviso cria `PENDING_REVIEW` com `kind PREPAYMENT`; com outro aviso pendente no contrato → `PAYMENT_ALREADY_NOTIFIED` |
| OE-27 | B, principal 500.000, parcela fixa 100.000; parcelas 1 a 3 gravadas (50.000 + 50.000 cada) e pagas; reforço `PREPAYMENT` 100.000 em 20/02 (parcela 3 já gravada) | não parcelado 250.000 e **dívida base 250.000** (500.000 − 150.000 de amortização − 100.000 de reforço); parcelas 4 a 6: 25.000 + 75.000; parcela 7: 25.000 + 25.000 = 50.000; juros depois do reforço 100.000. Na leitura anterior (base = principal − reforços = 400.000) seriam 5 parcelas e 200.000 de juros. Na A, o mesmo caso (não parcelado 235.000) dá 23.500/76.500, 16.000/84.000 e 7.500 + 74.500 = 82.000 |
| OE-28 | OE-27 com um 2º reforço de 25.000 depois de gravada a parcela 5 | a parcela 6 em diante usa a nova dívida base = não parcelado logo após o 2º reforço (100.000 − 25.000 = 75.000): juros 7.500, amort. 92.500 → limitada a 75.000; total 82.500; quita |

## 5. Alternativas consideradas

- **Gravar todo o cronograma na ativação**: impossível sem data final e errado a cada reforço (seria preciso apagar
  parcelas). Ver [ADR-0023](../adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md).
- **Reforço como parcela extra gravada**: obrigaria criar parcela a cada reforço e mexeria na numeração e no portal.
- **Reforço com pro rata no período corrente**: mais justo ao centavo, mas muda uma parcela já gravada (ADR-0006) e
  complica a conferência.
- **Nova modalidade em vez de reusar `INTEREST_ONLY`**: o nome e os `CHECK` já existem e nunca foram usados.
- **Só uma base de juros**: o Joel quer as duas, por contrato.
- **`PaymentConfirmed` v2 em paralelo**: desnecessário com o campo opcional omitido quando zero (§3.11).

## 6. Questões (decididas em 2026-12-09)

Respostas do Joel, repassadas pelo coordenador, ao PR desta RFC:

- **Q1 Dívida base com amortização antes do reforço.** **Decidido:** a base B é o principal em aberto logo depois de
  cada reforço, incorporando a amortização ordinária feita até ali; entre reforços fica fixa (§3.3, OE-27, OE-28).
  Exemplo: principal 5.000, parcela 1.000, B; depois de 3 parcelas (1.500 amortizados), reforço de 1.000 → base 2.500
  (juros 250); a leitura descartada (principal − reforços) daria base 4.000 (juros 400). É a **interpretação adotada a
  partir da frase do Joel** ("amortização e reforço podem ser a mesma coisa no fim das contas"); aceita por ele em
  09/12/2026.
- **Q2 Conferência atrasada.** **Decidido:** parcela gravada não muda; reforço confirmado depois de gravada a parcela
  seguinte só vale a partir da outra (OE-09).
- **Q3 Mínimo do reforço pelo portal.** **Decidido:** mínimo técnico de 1 centavo, sem mínimo de negócio.
- **Q4 Aviso pendente no portal.** **Decidido:** um aviso pendente por contrato, somando parcela e reforço.
- **Q5 Pagamento `REGULAR` acima da parcela.** **Decidido:** paga as vencidas (ou a parcela da vez) e o resto vira
  reforço automático, com aviso; o RN-R03 ("excedente segue para a próxima parcela") não vale nessa modalidade.
- **Q6 Limites.** **Decidido:** projeção até 360 períodos (`truncated`); "só juros há mais de 6 meses sem reforço" com
  6 fixo.
- **Q7 Parcela fixa múltipla de R$ 5?** **Decidido:** não exigido (só os juros são arredondados).

## 7. Plano de implementação

RFC, ADR-0023 e regras do PRD aceitas em 09/12/2026. Ordem: **T1 ∥ T2 → T3 → T4 → (T5 ∥ T6)**.

| Tarefa | Escopo | Arquivos principais | Depende de |
|---|---|---|---|
| **T1** finance | `open-ended.ts` (§3.9) e testes com o §4 (inclui mutação); `schedule.ts` sem o ramo `INTEREST_ONLY`; `allocation.ts`/`balance.ts` reusados por `allocateOpenEndedPayment`/`openEndedBalance`; exports | `packages/finance/src/open-ended.ts` (+ `.test.ts`), `schedule.ts`, `allocation.ts`, `balance.ts`, `index.ts` | — |
| **T2** schemas | `loanTypeSchema` com `INTEREST_ONLY`, `interestBaseSchema`, `paymentKindSchema`; simulate/create/update/views/renegotiate; `prepayment-quote.ts` novo; payments create/preview/views; `portal-pix.ts` (`PREPAYMENT` + `amountCents`); `dashboard-portfolio.ts`; eventos `payment-confirmed.ts` e `payment-reversed.ts` | `packages/schemas/src/api/lending/*`, `api/payments/*`, `events/payment-confirmed.ts`, `events/payment-reversed.ts`, `index.ts` | — (tipos alinhados com T1) |
| **T3** lending | migração `loans`; `scheduleInputOf`/criação/ativação; `ensureOpenEndedInstallments` + `OpenEndedInstallmentsPoller`; saldo/quitação/renegociação/baixa com não parcelado (`loan-assessment.ts`, `rolloverFigures`); `prepayment-quote`; renovar recusado; portal e painel (dados) | `apps/api/src/lending/infra/schema.ts` (+ migração), `application/loans-service.ts`, `application/loan-assessment.ts`, `application/open-ended-installments.ts` (novo), `infra/open-ended-poller.ts` (novo), `lending.module.ts`, `public/ensure-open-ended.ts` (novo), `public/open-installments.ts`, `public/portfolio-figures.ts`, `public/mark-loan-paid-off.ts`, `domain/reversal.ts`, `http/loans.controller.ts`, `application/portal-loans-service.ts`, `application/dashboard-service.ts` | T1, T2 |
| **T4** payments + treasury | migração `payments` (`kind`, `installment_id` nulo + `CHECK`, `pix_charges.option`); `kind` em criar/prévia; ensure antes de alocar; alocação sem parcela; evento com `prepaymentPrincipalCents`; bloqueio de estorno; `ConfirmedAllocation.installmentId` nulo; Pix de reforço no portal; ledger soma o campo | `apps/api/src/payments/infra/schema.ts` (+ migração), `application/payments-service.ts`, `application/preview-allocation.ts`, `infra/allocation-reader.ts`, `public/confirmed-allocations.ts`, `application/portal-pix-service.ts`, `domain/pix-options.ts`, `http/portal-pix.controller.ts`, `apps/api/src/treasury/application/ledger-consumer.ts` | T1, T2, T3 |
| **T5** web admin | novo contrato com A/B lado a lado; cartão "Juros mensais", histórico, botões; formulário e simulação de reforço; aviso de reforço automático no pagamento; cotação; renegociar com modalidade; sem teste de tela (fase atual) | `apps/web/components/loans/new-loan-form.tsx`, `components/loan-simulation.tsx`, `loans/loan-detail-view.tsx`, `loans/loan-actions.ts`, `loans/payoff-quote-view.tsx`, `loans/rollover-form.tsx`, `loans/prepayment-form.tsx` (novo), `components/payment-form.tsx`, `apps/web/lib/api/loans.ts`, `app/(admin)/emprestimos/[id]/page.tsx`, `app/(admin)/emprestimos/actions.ts` | T2, T3, T4 |
| **T6** home + portal + ficha | indicadores da home; portal (cartão, reforços, botão e Pix de reforço com simulação); selo na ficha | `apps/web/components/home/kpi-row.tsx`, `home/home-data.ts`, `home/review-list.tsx`, `components/portal/portal-loan-card.tsx`, `portal/portal-balance-panel.tsx`, `portal/portal-pix.tsx`, `portal/portal-prepayment.tsx` (novo), `components/people/person-sheet.tsx` | T2, T3, T4 |

Sobreposições (todas tocam `loans-service`/`loan-assessment`/`payments-service`/`ledger-consumer` ou as mesmas telas):

| Com | Onde | Recomendação |
|---|---|---|
| PR #37 (contratos na ficha) | `new-loan-form.tsx`, `person-sheet.tsx`, RFC-004 | entrar antes de T5/T6 |
| PR #39 (editar contrato ativo, ADR-0022) | `loans-service.ts`, `loan-repository.ts`, `payments-service.ts`, `payment-repository.ts`, `ledger-consumer.ts`, `loan-actions.ts`, `loan-detail-view.tsx`, `schemas/index.ts`, eventos, glossário, README, RFC-004 | entrar antes de T3/T4; a edição de contrato ativo sem pagamento precisa tratar `INTEREST_ONLY` (regravar só a parcela 1, aceitar parcela fixa e base) |
| PR #40 (dados iniciais na migração, ADR-0021) | `default-terms-repository.ts`, `migrate.mts`, README | entrar antes de T3 (ordem das migrações) |
| PR #41 (máscara de moeda) | `payment-form.tsx`, `money-field.tsx` | entrar antes de T5; o formulário de reforço usa o `money-field` |
| Futuro "encargos por parcela" | `loan-assessment.ts`, `partial-charges` | depois de T3; usar `openEndedBalance` |
| Futuro "cancelar contrato" | `loans-service.ts`, transições, `payments-service.ts` | depois de T4; cancelar `INTEREST_ONLY` com reforço segue o bloqueio de estorno |
| Desconto na quitação ([RFC-007](RFC-007-desconto-na-quitacao.md), [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md), já na staging) | `quotePayoff`, `payments-service.ts`, `ledger-consumer.ts`, `payment_allocations.kind` | em `INTEREST_ONLY` o devido da quitação é `openEndedBalance` (RN-C26); o desconto continua só sobre juros e encargos das parcelas gravadas e nunca toca o principal não parcelado; a alocação sem parcela é sempre `kind = 'PAYMENT'`; no evento, `Σ allocations + prepaymentPrincipalCents = amountCents` e o desconto segue nos campos próprios |

Uma tarefa por vez em cada um desses arquivos; T5 e T6 podem correr juntas (arquivos disjuntos).
