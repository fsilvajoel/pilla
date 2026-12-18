# RFC-009 — Contrato com parcelas fixas e reforços programados

| Campo | Valor |
|---|---|
| Status | Rascunho |
| Autor | Claude (tech lead) |
| Criado | 2026-12-18 |
| Implementa | PRD-005 (RF-200..RF-210, RN-CP01..RN-CP10, CA-CP-00..CA-CP-10) |
| Altera | RFC-002 (motor), RFC-004 (API), RFC-005 (banco), RFC-006 (modalidades; só convivência), RFC-008 (prévia) |
| Gera ADRs | nenhuma |

## 1. Objetivo

Permitir cadastrar, simular, ativar e cobrar o contrato "Parcelado com reforços programados": N parcelas fixas, cada uma com um reforço somado nos meses combinados, total fechado. Cenário de referência (PRD-005 §1): principal R$ 10.000,00, 6 parcelas de R$ 2.000,00, reforço de R$ 1.330,00 nos meses 2, 4 e 6, total R$ 15.990,00, juros R$ 5.990,00, taxa equivalente 998 bps.

A RFC define o modelo de dados, a função pura de `@pilla/finance`, os schemas e a API, a prévia no rascunho, a cobrança, a quitação e a renegociação, e o plano de implementação em tarefas de arquivos disjuntos. Não há cálculo novo de juros: o contrato é definido pelos pagamentos combinados (PRD-005 §8, pergunta 2).

## 2. Contexto

### 2.1 Referências

- [PRD-005](../prd/PRD-005-contrato-parcelas-fixas-reforcos-programados.md): escopo (§4 a §9) e decisões adotadas (§8), que valem como aprovadas pelo Joel.
- ADRs: [ADR-0004](../adr/0004-dinheiro-em-centavos.md) (centavos, sem `float`), [ADR-0005](../adr/0005-valores-derivados.md) (valores derivados), [ADR-0006](../adr/0006-registros-imutaveis-e-auditoria.md) (parcela gravada não muda), [ADR-0008](../adr/0008-condicoes-congeladas-no-contrato.md) (condições congeladas), [ADR-0012](../adr/0012-idioma-codigo-ingles-docs-portugues.md) (código em inglês, docs em português), [ADR-0017](../adr/0017-estrategia-de-testes.md) (testes só de lógica pura), [ADR-0022](../adr/0022-edicao-de-contrato-ativo-sem-pagamento.md) (ativo não edita), [ADR-0023](../adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md) (parcelas por período e alocação sem parcela).
- RFCs: [RFC-002](RFC-002-motor-de-calculo-financeiro.md), [RFC-004](RFC-004-api-e-eventos.md), [RFC-005](RFC-005-modelo-fisico-banco.md), [RFC-006](RFC-006-juros-mensais-com-reforco.md), [RFC-008](RFC-008-previa-do-contrato-em-rascunho.md).

### 2.2 Estado atual do código (fatos conferidos)

- `LoanType` aceita `INSTALLMENT`, `SINGLE_PAYMENT`, `INTEREST_ONLY` (`packages/schemas/src/api/lending/simulate-loan.ts`, `loanTypeSchema`). O `CHECK loans_type_check` do banco aceita também `CUSTOM`, não criável pela API.
- `generateSchedule` (`packages/finance/src/schedule.ts`) gera `INSTALLMENT` e `SINGLE_PAYMENT`; com `installmentAmount` usa a parcela informada e `principal_i = splitEvenly(principal, n)[i]`, `juros_i = parcela − principal_i`. `rateFromInstallment` calcula a taxa implícita (meio para cima, bps) com `periodsFor`.
- `loans.fixed_installment_cents` já existe (RFC-006), mas o `CHECK loans_open_ended_check` o limita a `INTEREST_ONLY` e exige `interest_base` nulo nos demais tipos.
- `initialInstallments` (`loans-service.ts`) chama `generateSchedule(scheduleInputOf(loan, disbursedAt))` para tudo que não é aberto; `scheduleInputOf` só conhece `INSTALLMENT` e `SINGLE_PAYMENT` e lança erro nos demais.
- `installments` já tem `total = principal + interest` (`CHECK`) e `UNIQUE (loan_id, number)`.

## 3. Proposta

### 3.1 Modalidade e condições congeladas

Nova modalidade explícita (PRD-005 §8, pergunta 1): `LoanType = "INSTALLMENT_SCHEDULED_PREPAYMENT"`, rótulo "Parcelado com reforços programados". `CUSTOM` não é tocado.

Condições do contrato, todas congeladas na criação (RN-CP09, ADR-0008):

| Campo | Significado |
|---|---|
| `fixedInstallmentCents` | parcela fixa de cada mês (coluna já existente, passa a valer também aqui) |
| `installmentCount` | nº de parcelas (coluna já existente) |
| `scheduledPrepaymentCents` | valor do reforço somado à parcela dos meses de reforço |
| `prepaymentEveryPeriods` | reforço a cada N períodos (posições N, 2N, 3N… até `installmentCount`); xor com `prepaymentPositions` |
| `prepaymentPositions` | lista explícita de posições (1..`installmentCount`) |
| `equivalentRateBps` | taxa equivalente (RN-CP10), calculada no servidor e gravada |
| `referenceRateBps` | taxa de referência informada, opcional, só exibição |
| `roundingStepCents` | passo copiado do padrão (já existe; não é usado no cálculo, RN-CP02) |

Mais `frequency`, `firstDueDate`, multa, mora e carência, que já existem.

**Normalização das posições.** O servidor e a prévia convertem `prepaymentEveryPeriods` em lista: `[N, 2N, ...]` com todo múltiplo de N menor ou igual a `installmentCount`. A função de `@pilla/finance` recebe sempre a lista já normalizada e ordenada (§3.3). A função de normalização (`normalizePrepaymentPositions`) mora em `@pilla/finance`, no mesmo arquivo, para servidor e navegador usarem a mesma. Exemplo: `installmentCount = 6`, `prepaymentEveryPeriods = 2` → `[2, 4, 6]`.

### 3.2 Banco (migrações só para frente, RFC-005 §8)

Uma migração em `apps/api/migrations/lending/0005_...sql`, com o schema Drizzle (`apps/api/src/lending/infra/schema.ts`) atualizado junto:

`loans` (colunas novas, todas nulas):
- `scheduled_prepayment_cents bigint null`;
- `prepayment_every_periods integer null`;
- `prepayment_positions integer[] null`;
- `equivalent_rate_bps integer null`;
- `reference_rate_bps integer null`.

`loans.monthly_interest_rate_bps` continua `NOT NULL`: para a nova modalidade recebe o mesmo valor de `equivalent_rate_bps` (premissa P1, §9), como o contrato pela parcela já grava a taxa calculada.

`CHECK` novos (nomes sugeridos):
- `loans_type_check` é recriado incluindo `'INSTALLMENT_SCHEDULED_PREPAYMENT'`.
- `loans_open_ended_check` é substituído por `loans_type_fields_check`, com três ramos:
  - `INTEREST_ONLY`: como hoje (`fixed_installment_cents > 0` e `interest_base` válido) e todos os campos de reforço programado nulos;
  - `INSTALLMENT_SCHEDULED_PREPAYMENT`: `fixed_installment_cents > 0`, `installment_count >= 1`, `scheduled_prepayment_cents > 0`, `equivalent_rate_bps IS NOT NULL AND >= 0`, `interest_base IS NULL`, `installment_amount_cents IS NULL`, e `(prepayment_every_periods IS NOT NULL) <> (prepayment_positions IS NOT NULL)`;
  - demais tipos: `fixed_installment_cents`, `interest_base` e os cinco campos novos nulos.
- `prepayment_every_periods IS NULL OR prepayment_every_periods >= 1`.
- `prepayment_positions IS NULL OR cardinality(prepayment_positions) >= 1`.
- `reference_rate_bps IS NULL OR reference_rate_bps >= 0`.

Validar dentro do array (1 ≤ posição ≤ `installment_count`, sem duplicatas, ordenada) fica na aplicação (RF-201); o banco garante só os `CHECK` acima.

`installments`: coluna opcional `scheduled_prepayment_cents bigint null` com `CHECK (scheduled_prepayment_cents IS NULL OR (scheduled_prepayment_cents > 0 AND scheduled_prepayment_cents <= total_cents))`. Serve só para rastreabilidade (separar fixo e reforço em relatório); nenhum cálculo de cobrança a lê (RN-CP04). Preenchida nos meses de reforço; nula nos demais e em todos os outros tipos.

Dados existentes: o tipo é novo, então os `CHECK` valem sem backfill. A migração confere que nenhuma linha viola o novo `loans_type_fields_check` e falha se houver (mesmo padrão da migração `0002`).

### 3.3 Função pura em `@pilla/finance`

Arquivo novo `packages/finance/src/scheduled-prepayment.ts`, exportado em `index.ts`. Tudo em `bigint` (`Cents`, `Bps`), sem `float` (ADR-0004, RN-CP02).

```ts
import type { Bps, Cents } from "./money";
import type { Frequency } from "./due-dates";
import type { IsoDate } from "./date";

export interface ScheduledPrepaymentTerms {
  readonly principal: Cents;
  readonly fixedInstallmentCents: Cents;
  readonly installmentCount: number;
  readonly scheduledPrepaymentCents: Cents;
  /** posições (1..installmentCount) dos reforços, ordenadas, sem duplicatas, já normalizadas */
  readonly prepaymentPositions: readonly number[];
}

export interface ScheduledPrepaymentLine {
  /** 1..installmentCount */
  readonly number: number;
  readonly fixedCents: Cents;
  /** 0n nos meses sem reforço */
  readonly prepaymentCents: Cents;
  /** fixedCents + prepaymentCents */
  readonly totalCents: Cents;
  readonly principalCents: Cents;
  readonly interestCents: Cents;
}

export interface ScheduledPrepaymentSchedule {
  readonly lines: readonly ScheduledPrepaymentLine[];
  /** soma de totalCents − principal */
  readonly interestTotalCents: Cents;
  readonly equivalentRateBps: Bps;
}

export function generateScheduleWithScheduledPrepayment(
  terms: ScheduledPrepaymentTerms,
  frequency: Frequency,
): ScheduledPrepaymentSchedule;

/** `[N, 2N, ...]` até `installmentCount`; erro se N < 1 ou installmentCount < 1. */
export function normalizePrepaymentPositions(everyPeriods: number, installmentCount: number): number[];
```

O parâmetro `frequency` entra só para o cálculo da taxa equivalente (`periodsFor`, RN-C02); as datas de vencimento continuam vindo de `generateDueDates`, chamada fora da função (§3.5), para a função ficar pura nos valores.

Regras:

1. **Validação** (erro `ScheduleError`, código `INVALID_SCHEDULE`): `principal > 0`; `fixedInstallmentCents > 0`; `scheduledPrepaymentCents > 0`; `installmentCount` inteiro ≥ 1; posições não vazias, inteiras, estritamente crescentes (logo sem duplicatas) e dentro de 1..`installmentCount`; total do contrato maior que o principal.
2. **Total** (RN-CP01): `total = installmentCount × fixedInstallmentCents + posições.length × scheduledPrepaymentCents`.
3. **Linha k** (RN-CP05): `fixedCents = fixedInstallmentCents`; `prepaymentCents = k ∈ posições ? scheduledPrepaymentCents : 0n`; `totalCents = fixedCents + prepaymentCents`.
4. **Principal e juros** (RN-CP03): `principalCents_k = splitEvenly(principal, installmentCount)[k − 1]`; `interestCents_k = totalCents_k − principalCents_k`. Se algum `interestCents_k` ficar negativo, `ScheduleError` ("parcela menor que o principal da linha"), igual a `generateSchedule`.
5. **Juros totais**: `interestTotalCents = Σ interestCents_k = total − principal`.
6. **Taxa equivalente** (RN-CP10): mesma conta de `rateFromInstallment` (meio para cima, bps, períodos de `periodsFor`), com os juros totais no lugar de `parcela × n − principal`. Para não duplicar a aritmética, extrair o miolo de `rateFromInstallment` para `rateFromInterest(principal, interest, count, frequency)` em `schedule.ts`; `rateFromInstallment` passa a chamá-la, sem mudar resultado.

Caso do Joel (principal 1.000.000, fixa 200.000, n = 6, reforço 133.000, posições `[2, 4, 6]`, mensal):

| k | fixedCents | prepaymentCents | totalCents | principalCents | interestCents |
|---|---|---|---|---|---|
| 1 | 200.000 | 0 | 200.000 | 166.666 | 33.334 |
| 2 | 200.000 | 133.000 | 333.000 | 166.666 | 166.334 |
| 3 | 200.000 | 0 | 200.000 | 166.666 | 33.334 |
| 4 | 200.000 | 133.000 | 333.000 | 166.666 | 166.334 |
| 5 | 200.000 | 0 | 200.000 | 166.666 | 33.334 |
| 6 | 200.000 | 133.000 | 333.000 | 166.670 | 166.330 |

`interestTotalCents = 599.000`; `equivalentRateBps = 599.000 × 10000 ÷ (1.000.000 × 6) = 998,33 → 998`.

Nota: o reforço de R$ 1.330,00 do PRD são 133.000 centavos; o total dá 1.599.000 centavos (R$ 15.990,00).

### 3.4 Schemas (`packages/schemas/src/api/lending/`)

- `loanTypeSchema` ganha `"INSTALLMENT_SCHEDULED_PREPAYMENT"`. O glossário (`docs/`) ganha o termo, e o nome `scheduledPrepayment` fica distinto de `prepayment` (RN-CP08).
- Campos novos opcionais em `simulateLoanRequest`, `createLoanRequest` e no corpo de edição de rascunho: `scheduledPrepaymentCents` (`positiveCentsSchema`), `prepaymentEveryPeriods` (`z.int().positive()`), `prepaymentPositions` (`z.array(z.int().positive()).min(1)`), `referenceRateBps` (`bpsSchema`). `fixedInstallmentCents` e `installmentCount` já existem. A taxa de referência é aceita em `referenceRateBps`, não em `monthlyInterestRateBps` (que continua com o sentido atual nos outros tipos).
- `termsIssues` ganha o ramo da nova modalidade. Exige: `installmentCount`, `fixedInstallmentCents`, `scheduledPrepaymentCents` e exatamente um de `prepaymentEveryPeriods` / `prepaymentPositions`; recusa: `monthlyInterestRateBps`, `installmentAmountCents`, `interestBase`. Nos outros tipos, os campos de reforço programado e `referenceRateBps` são recusados. Continua sendo uma função pura, testável sem banco.
- Validações de RF-201 que dependem de mais de um campo (posições dentro de 1..`installmentCount`, sem duplicatas; total maior que o principal) ficam numa função pura `scheduledPrepaymentIssues(r): string[]` no mesmo arquivo, chamada pelo `superRefine` de simulação e criação e pela edição. Mensagens por campo (`path` = campo), como `checkTerms`.
- **RF-201, lista exata**: `installmentCount > 0`; `fixedInstallmentCents > 0`; `scheduledPrepaymentCents > 0`; `prepaymentEveryPeriods > 0` xor `prepaymentPositions` não vazio; cada posição com 1 ≤ posição ≤ `installmentCount`; sem duplicatas; total (RN-CP01) maior que o principal. A soma "parcelas fixas + reforços = total" do RF-201 vale por construção (o total é calculado, não informado); não existe campo de total.
- Resposta da simulação (`simulateLoanResponse`) ganha o bloco opcional `scheduledPrepayment: { lines, interestTotalCents, equivalentRateBps, totalCents } | null`, nulo nos outros tipos. `lines` é `[{ number, dueDate, fixedCents, prepaymentCents, totalCents, principalCents, interestCents }]`. Os campos antigos continuam preenchidos (`schedule` com `number, dueDate, principalCents, interestCents, totalCents`; `interestCents`, `totalCents`, `installmentAmountCents` = parcela fixa, `periodRateBps` = `equivalentRateBps`), para o consumidor atual não quebrar. `openEnded` fica nulo.
- Detalhe do contrato (`loan-views.ts`, `loanDetailResponse`) ganha os campos congelados do reforço programado (nulos nos outros tipos) e `equivalentRateBps`; a lista de parcelas ganha `scheduledPrepaymentCents` (nulo quando não houve reforço).

### 3.5 API e `loans-service`

- **Simulação** (`POST /loans/simulate`): quando `type = INSTALLMENT_SCHEDULED_PREPAYMENT`, o serviço normaliza as posições, gera as datas com `generateDueDates` (mesma entrada de `generateSchedule`) e chama `generateScheduleWithScheduledPrepayment`. Combina datas e linhas com `pairUp` (tamanhos diferentes é erro). Sem gravar nada.
- **Criação** (`POST /loans`): grava em `DRAFT`, com `equivalentRateBps` calculado pelo servidor (nunca aceito do cliente), `monthlyInterestRateBps = equivalentRateBps`, `roundingStepCents` copiado do padrão. Se `prepaymentEveryPeriods` foi informado, é gravado como informado (não se grava a lista derivada: ADR-0005). `creationPricing` (`loan-pricing.ts`) ganha o ramo da nova modalidade, que devolve `{ monthlyInterestRateBps: equivalentRateBps, installmentAmountCents: null }`.
- **Edição de rascunho**: aceita todos os campos do RF-200 e recalcula `equivalentRateBps` (`amendedPricing` ganha o mesmo ramo). Fora de `DRAFT`, vale ADR-0022 / RN-CP07: recusa e orienta renegociar.
- **Ativação** (`POST /loans/{id}/activate`): `initialInstallments` ganha um ramo antes do `generateSchedule`:
  - `scheduleInputOf` **não serve** para a nova modalidade: seu retorno (`ScheduleInput`) só descreve `INSTALLMENT` e `SINGLE_PAYMENT`, e ele lança erro para os demais tipos. O ramo novo monta os termos de `generateScheduleWithScheduledPrepayment` a partir da linha do contrato (lê `prepaymentPositions` ou normaliza `prepaymentEveryPeriods`) e as datas de `generateDueDates`. `scheduleInputOf` não muda.
  - Grava as N parcelas de uma vez (como `INSTALLMENT`), cada uma com `principalCents`, `interestCents`, `totalCents` e `scheduledPrepaymentCents` (nulo nos meses sem reforço). Parcela gravada não muda (ADR-0006).
- **Detalhe** (`GET /loans/{id}`): em `DRAFT` devolve só os campos congelados (a prévia é do navegador, §3.6); de `ACTIVE` em diante, as parcelas gravadas.
- `isOpenEnded` continua verdadeiro só para `INTEREST_ONLY`; a nova modalidade é cronograma fechado em tudo que consulta esse predicado (painel, projeção, avaliação).

### 3.6 Prévia no rascunho e tela

**Prévia (RF-203, RFC-008).** `apps/web/lib/loan-draft-preview.ts` ganha o ramo da nova modalidade: monta os termos, normaliza as posições e chama a **mesma** função de `@pilla/finance` (o web importa o pacote, não o backend). Sem chamada de API, sem gravar parcelas. O resultado é `{ kind: "SCHEDULED_PREPAYMENT", lines, ... }`, ao lado dos tipos atuais. Erros do motor viram `{ kind: "ERROR" }` como hoje. O teste de igualdade da RFC-008 ganha o caso do Joel e um caso com `prepaymentEveryPeriods` e posições explícitas, comparando a prévia com a função chamada como o serviço a chama.

**Formulário** (`apps/web/components/loans/new-loan-form.tsx`), conforme PRD-005 §8, pergunta 6, com a recomendação adotada até o Joel confirmar:
- nova opção "Parcelado com reforços programados" no select Modalidade;
- campos: parcela fixa (R$), nº de parcelas, valor do reforço (R$), periodicidade do reforço (opção "A cada N meses" com campo numérico, ou "Meses específicos" com lista de números, validada de 1 a N e sem repetição), taxa de referência (opcional); multa, mora, carência e passo como nos outros tipos; sem base de juros e sem taxa mensal;
- a edição de rascunho usa o mesmo formulário (RF-204).

**Simulação e detalhe.** `DataTable` padrão do PRD-004 com 7 colunas: Nº, Vencimento, Parcela fixa, Reforço, Total, Principal, Juros. Resumo: valor emprestado, taxa de referência (se houver), taxa equivalente (somente leitura, "9,98% a.m. simples" no caso do Joel), juros, total a receber, parcela fixa, reforço, nº de parcelas. Em `DRAFT`, badge "Previsão" (RFC-008). A formatação da taxa equivalente é `bps / 100` com duas casas, feita em função pura de formatação já existente.

### 3.7 Alocação e cobrança (RN-CP04, RN-CP05, RF-207)

- Uma parcela por mês: o reforço está dentro de `totalCents` da parcela. Nenhum pagamento `PREPAYMENT`, nenhuma alocação sem parcela, nenhum `prepaymentPrincipalCents` em `PaymentConfirmed` (CA-CP-05).
- O pagamento é `REGULAR`, alocado na parcela com a ordem existente (encargos → juros → principal, RN-R02). O motor de alocação (`allocation.ts`) e de encargos (`late-charges.ts`) não mudam: veem uma parcela comum.
- Multa e mora incidem sobre o valor em aberto do vencimento (fixo + reforço); a carência vale como nos outros tipos. Os valores exatos de CA-CP-06 são conferidos num teste de função pura de `late-charges` com a parcela de 333.000 centavos (já coberto pela API existente; a RFC não altera a fórmula).
- Antecipar o reforço = pagar a parcela do mês antes do vencimento, como hoje (PRD-005 §8, pergunta 5). A rota de `PREPAYMENT` do portal e do painel recusa contrato desta modalidade (como recusa contrato não aberto).

### 3.8 Quitação, renegociação, eventos

- **Quitação** (RF-208): `payoffAmount` já soma principal + juros em aberto das parcelas gravadas + encargos, sem juro futuro. Como a ativação grava as N parcelas, nada muda. O desconto da RFC-007 vale como nos outros tipos.
- **Renegociação** (RF-209): `rolloverFigures` já parte das parcelas em aberto e inclui as não vencidas, já que todas estão gravadas. O novo contrato pode ser de qualquer modalidade, inclusive esta (a tela de renegociação passa a oferecer a nova opção; o schema de renegociação herda os campos do §3.4). Nenhuma mudança de função em `loan-assessment.ts`; teste de regressão com contrato desta modalidade.
- **Eventos** (RFC-004): nenhum evento novo e nenhum campo novo. `LoanActivated`, `PaymentConfirmed` e `PaymentReversed` seguem em v1, sem `prepaymentPrincipalCents`. A tesouraria soma `installments.totalCents` como hoje.
- **Estorno**: como pagamento `REGULAR` comum.

### 3.9 O que NÃO muda

- `INTEREST_ONLY`: cronograma aberto, `PREPAYMENT` avulso, alocação sem parcela e `loans_open_ended_check` equivalente (RN-CP08, RFC-006 inteira). O ramo `INTEREST_ONLY` do novo `CHECK` reproduz o antigo.
- `INSTALLMENT` e `SINGLE_PAYMENT`: `generateSchedule`, `scheduleInputOf`, `hasRateXorInstallment` e as validações atuais ficam como estão.
- `CUSTOM`: continua só no banco.
- Portal do cliente: sem tela nova; mostra uma parcela por mês com o valor total (fora de escopo, PRD-005 §3).
- Relatórios e tesouraria: sem mudança.

## 4. Casos de teste / critérios

Só lógica pura (ADR-0017). Nada de teste de tela; os critérios de tela do PRD-005 (CA-CP-00 a 03, 05, 06, 08) são verificação manual.

### 4.1 `packages/finance` (`scheduled-prepayment.test.ts`)

| ID | Caso | Esperado |
|---|---|---|
| T-FIN-01 | Caso do Joel (§3.3) | totais 200.000 / 333.000 alternados; juros por linha da tabela; `interestTotalCents = 599.000`; `equivalentRateBps = 998` (CA-CP-00, CA-CP-04, RF-210) |
| T-FIN-02 | Σ principal = principal e Σ total = total (RN-CP01) | vale para tabela de contratos (n de 1 a 12, posições variadas) |
| T-FIN-03 | `normalizePrepaymentPositions(2, 6)` e `(4, 6)` e `(7, 6)` | `[2,4,6]`, `[4]`, `[]` (o chamador recusa lista vazia) |
| T-FIN-04 | Taxa equivalente: meio para cima e `rateFromInterest` igual a `rateFromInstallment` no caso uniforme | confere com `rateFromInstallment` existente |
| T-FIN-05 | Erros: principal ≤ 0, parcela ≤ 0, reforço ≤ 0, `installmentCount` 0 ou fracionário, posição 0, > n, repetida, fora de ordem, lista vazia, total ≤ principal, juros de linha negativo | `ScheduleError` |
| T-FIN-06 | Propriedade: nenhum resultado usa `number` fracionário nem perde centavo | soma exata em `bigint` |
| T-FIN-07 | Regressão de `generateSchedule` e `rateFromInstallment` após extrair `rateFromInterest` | testes de `schedule.test.ts` passam sem alteração |

### 4.2 `packages/schemas`

| ID | Caso | Esperado |
|---|---|---|
| T-SCH-01 | Requisições válidas da nova modalidade (lista e periodicidade) | aceitas |
| T-SCH-02 | CA-CP-10: `installmentCount` inválido, parcela ≤ 0, reforço ≤ 0, ambos ou nenhum dos dois campos de periodicidade, posição > n, posição duplicada, total ≤ principal | cada um recusado, com o campo no `path` |
| T-SCH-03 | `monthlyInterestRateBps`, `installmentAmountCents` e `interestBase` na nova modalidade; campos de reforço nos outros tipos | recusados |
| T-SCH-04 | Contratos `INSTALLMENT`, `SINGLE_PAYMENT`, `INTEREST_ONLY` existentes (CA-CP-09) | testes atuais passam sem alteração |
| T-SCH-05 | Resposta da simulação com o bloco novo e com `scheduledPrepayment: null` | ambas aceitas |

### 4.3 `apps/api` (lógica pura e serviço com PGlite)

| ID | Caso | Esperado |
|---|---|---|
| T-API-01 | Simulação do caso do Joel (CA-CP-01) | 6 linhas, datas 20/12/2026 a 20/05/2027, totais e 998 bps iguais à função pura |
| T-API-02 | Criação em `DRAFT` com `prepaymentEveryPeriods = 2` | grava `equivalent_rate_bps = 998` e nenhuma parcela (CA-CP-02) |
| T-API-03 | Ativação com `disbursedAt = 20/12/2026` (CA-CP-03) | 6 parcelas, `totalCents` [200000, 333000, ...], `scheduled_prepayment_cents` só nos meses 2, 4, 6 |
| T-API-04 | Edição de contrato `ACTIVE` (CA-CP-08) | recusada |
| T-API-05 | Migração: `CHECK`s recusam linha incoerente (xor, reforço ≤ 0, tipo novo com `interest_base`) e aceitam `INTEREST_ONLY` como antes | conforme o §3.2 |
| T-API-06 | Pagamento da parcela 2, em dia e com atraso (CA-CP-05, CA-CP-06) | alocação encargos → juros → principal; sem `prepaymentPrincipalCents` |
| T-API-07 | Quitação após 3 parcelas (CA-CP-07) | só principal + juros das parcelas 4 a 6 + encargos |
| T-API-08 | Regressão `INTEREST_ONLY` (CA-CP-09) | testes OE-01 a OE-28 da RFC-006 passam sem alteração |

### 4.4 `apps/web` (só lógica pura)

| ID | Caso | Esperado |
|---|---|---|
| T-WEB-01 | `preview` da nova modalidade igual à função de `@pilla/finance` chamada como o serviço, caso do Joel e variações (CA-CP-02, RF-203) | linha a linha igual |
| T-WEB-02 | Função pura de validação da lista de posições do formulário | mesmas regras de RF-201 |
| T-WEB-03 | Regressão dos testes de `loan-draft-preview` e `simulation` existentes | passam |

## 5. Alternativas consideradas

1. **Estender `INSTALLMENT`** com campos de reforço: rejeitada. Mistura parcelas uniformes com parcelas com reforço e quebra `hasRateXorInstallment` e `termsIssues` (PRD-005 §8, pergunta 1).
2. **Ativar `CUSTOM`**: rejeitada. Semântica "parcelas informadas manualmente" (RFC-002 §3.4); não é criável hoje e não valida reforço.
3. **Reforço como `PREPAYMENT` e alocação sem parcela**: rejeitada (RN-CP04, RN-CP08). Reduz juros futuros, cria duas cobranças no mês e foge do padrão de parcela única por vencimento.
4. **Linha de reforço separada, com data própria**: rejeitada (PRD-005 §8, pergunta 3). Duplica cobrança, multa e mora.
5. **Tabela própria para posições** (`loan_prepayment_positions`): rejeitada. Lista curta e imutável depois da criação; `integer[]` com `CHECK` de cardinalidade basta e evita junção. Reabrir só se houver consulta por posição.
6. **Gravar sempre a lista normalizada, sem `prepaymentEveryPeriods`**: rejeitada. Perde o que o usuário informou; a normalização é função pura barata (ADR-0005).
7. **Estender `generateSchedule` em vez de função nova**: rejeitada. O retorno e a entrada têm forma diferente (fixo + reforço por linha) e `generateSchedule` é usada por três caminhos que não devem mudar.

## 6. Riscos

| Risco | Mitigação |
|---|---|
| Dois conceitos parecidos (`scheduledPrepayment` e `prepayment`) | nomes distintos no código, glossário e RN-CP08; regressão de `INTEREST_ONLY` (T-API-08) |
| Troca do `loans_open_ended_check` por um `CHECK` de três ramos | testes de migração em PGlite (T-API-05); migração só para frente (RFC-005 §8) |
| Prévia e servidor divergirem | ambos chamam a mesma função de `@pilla/finance`; teste de igualdade (T-WEB-01) |
| Consulta que usa `installmentAmountCents` ou `isOpenEnded` tratar o tipo novo como `INSTALLMENT` por engano | `grep` de `loan.type` e `isOpenEnded` na T3 e checagem de cada `switch`/`if` por tipo; teste de tipo com `never` onde houver `switch` |
| Taxa equivalente arredondada confundir o usuário | rótulo "somente leitura, referência" na tela; valores do contrato nunca derivam dela (RN-CP06) |
| Relatórios futuros precisarem separar fixo e reforço | coluna opcional `installments.scheduled_prepayment_cents` (§3.2) |

## 7. Plano de implementação

Tarefas com arquivos disjuntos. Ordem: T1 → T2 → T3 → T4 (T2 depende só do tipo `LoanType`, mas importa `normalizePrepaymentPositions` da T1 se a validação a usar; T3 e T4 dependem de T1 e T2). O Claude orquestra e audita; o código vai pelo roteador (`despachar.sh`).

### T1 — `@pilla/finance`

- **Arquivos**: `packages/finance/src/scheduled-prepayment.ts` e `scheduled-prepayment.test.ts` (novos); `packages/finance/src/schedule.ts` (extrair `rateFromInterest`, sem mudar comportamento); `packages/finance/src/index.ts` (exports).
- **Critérios**: §3.3 completo; T-FIN-01 a T-FIN-07; sem `float`; tipos fortes, sem `any`.
- **Validação**: `pnpm --filter @pilla/finance test` e `pnpm --filter @pilla/finance typecheck`.

### T2 — `@pilla/schemas`

- **Arquivos**: `packages/schemas/src/api/lending/simulate-loan.ts`, `create-loan.ts`, o schema de edição de rascunho e de renegociação (arquivos já existentes em `packages/schemas/src/api/lending/`), `loan-views.ts`, `packages/schemas/src/api/api.test.ts` (casos T-SCH-01 a T-SCH-05).
- **Critérios**: §3.4 completo; RF-201 como lista exata; contratos atuais sem regressão (CA-CP-09).
- **Validação**: `pnpm --filter @pilla/schemas test` e `pnpm --filter @pilla/schemas typecheck`.

### T3 — `apps/api` (inclui migração)

- **Arquivos**: `apps/api/src/lending/infra/schema.ts`; `apps/api/migrations/lending/0005_*.sql` e o `meta` gerado pelo drizzle-kit; `apps/api/src/lending/application/loans-service.ts` (ramo em `initialInstallments`, simulação, detalhe); `apps/api/src/lending/application/loan-pricing.ts`; testes novos ao lado (`loan-scheduled-prepayment.test.ts` e ajuste dos existentes que enumeram tipos).
- **Critérios**: §3.2, §3.5, §3.7, §3.8; T-API-01 a T-API-08; `scheduleInputOf` intocada; a rota de `PREPAYMENT` recusa a nova modalidade.
- **Validação**: `pnpm --filter @pilla/api test` e `pnpm --filter @pilla/api typecheck`. Não rodar a suíte completa em paralelo com outros agentes (VM com 4 CPUs).

### T4 — `apps/web`

- **Arquivos**: `apps/web/lib/loan-draft-preview.ts` e `.test.ts`; `apps/web/lib/simulation.ts` (ramo da nova modalidade, sem tocar os existentes); `apps/web/components/loans/new-loan-form.tsx`; `apps/web/components/loans/loan-draft-preview.tsx`; `apps/web/components/loans/loan-detail-view.tsx`; componente de simulação em `apps/web/components/loans/`; função pura de validação da lista de posições com teste (`apps/web/lib/prepayment-positions.ts` e `.test.ts`).
- **Critérios**: §3.6; T-WEB-01 a T-WEB-03; sem teste de tela (ADR-0017); `DataTable` padrão do PRD-004; verificação manual de CA-CP-00 a CA-CP-03.
- **Validação**: `pnpm --filter @pilla/web test` e `pnpm --filter @pilla/web typecheck`.

Código e docs técnicas conferidos no Context7 (`ctx7`) quando tocarem Drizzle (colunas `integer[]` e `CHECK`) e Zod.

## 8. Questões abertas

| # | Questão | Recomendação |
|---|---|---|
| 1 | **PRD-005 §8, pergunta 6 (tela), em aberto**: formulário com "A cada N meses" ou "Meses específicos", tabela de 7 colunas e resumo. | Seguir a recomendação do PRD (§3.6) até o Joel confirmar. Se ele quiser só uma das duas formas, remover a outra do formulário sem mudar API nem banco (o servidor já aceita as duas, xor). |
| 2 | Decisões 1 a 5 e 7 do PRD foram tomadas pelo agente na ausência do Joel e seguem "a confirmar". | A RFC as adota. Se o Joel mudar alguma (por exemplo, data própria para o reforço), voltar a esta RFC antes de codar. |
| 3 | Mostrar a decomposição fixo + reforço no portal do cliente | Fora de escopo; RFC futura. |
| 4 | Arredondar a taxa equivalente a 2 casas na tela (998 bps = 9,98%) | Sim; o valor gravado é o inteiro em bps. |

## 9. Premissas tomadas na redação

- **P1**: `loans.monthly_interest_rate_bps` (NOT NULL) recebe o mesmo valor de `equivalent_rate_bps` na nova modalidade, para não relaxar a restrição existente nem quebrar consumidores atuais da coluna.
- **P2**: `fixed_installment_cents` e `installment_count` são reaproveitadas (já existem); só o `CHECK` de tipo é trocado.
- **P3**: `prepayment_positions` como `integer[]`, não tabela própria (§5, item 5).
- **P4**: a simulação mantém os campos antigos preenchidos e acrescenta o bloco `scheduledPrepayment`, para não quebrar a tela de simulação atual.
- **P5**: os nomes dos arquivos de teste, da migração `0005` e dos componentes de tela são sugestões; a T3 e a T4 ajustam aos nomes reais ao abrir os arquivos.
