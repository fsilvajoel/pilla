# RFC-008 — Prévia do contrato em rascunho

| Campo | Valor |
|---|---|
| Status | Rascunho |
| Autor | Claude (tech lead) |
| Criado | 2026-12-18 |
| Implementa | PRD-003 (RF-100..RF-121, RN-DC01..09) |
| Altera | nenhuma RFC (sem mudança de API) |
| Gera ADRs | nenhuma |

## 1. Objetivo

Exibir, na tela de detalhe do contrato em status **DRAFT**, uma prévia do cronograma de parcelas e dos valores principais (juros, total, Pago = R$ 0,00, Saldo devedor = total previsto) calculada no navegador, reusando a lógica de simulação existente. A prévia deve recalcular instantaneamente quando o usuário altera a "Data do desembolso" em `LoanDraftActions`, sem nova chamada à API. Em contratos sem prazo (`INTEREST_ONLY`), mostrar ∞ no número de parcelas, taxa ao mês visível, juros do primeiro período e saldo devedor = principal + texto "juros mensais" (sem total fixo). O botão "Registrar pagamento" deve ficar oculto apenas no `LoanDetailView` quando o status for `DRAFT`.

## 2. Contexto

### Decisões do produto (PRD-003)
- Prévia calculada no **navegador**, reusando a função de simulação; sem gravar parcelas na criação.
- Data de desembolso = hoje em Brasília, recalculada na tela ao mudar a data em `LoanDraftActions`.
- Em `DRAFT`: Pago = R$ 0,00 e Saldo devedor = total previsto (principal + juros).
- Contrato sem prazo (`INTEREST_ONLY`): mostra ∞ no lugar do nº de parcelas e saldo = principal + texto "juros mensais" (sem total fixo).
- Taxa ao mês visível em todos os status.
- Botão "Registrar pagamento" não aparece em `DRAFT`.

### Estado atual do código (fatos conferidos)

**API (`GET /loans/{id}` — `LoanDetailResponse`)**: já devolve todos os campos necessários para a prévia:
- `type`, `principalCents`, `monthlyInterestRateBps` (taxa implícita gravada na criação por `creationPricing`), `installmentAmountCents` (nulo se pela taxa), `installmentCount` (nulo em `INTEREST_ONLY`), `fixedInstallmentCents`, `interestBase`, `frequency`, `firstDueDate`, `roundingStepCents`, `status`.
- **Não há mudança de API/schema**: a API já tem os termos congelados (ADR-0008); a prévia é derivada (ADR-0005); o cálculo no cliente é padrão desde ADR-0013 e RF-10.

**Simulação existente (`apps/web/lib/simulation.ts`)**:
- `simulate(request, disbursementDate)`: exige `installmentCount`; sempre gera tipo `INSTALLMENT` com `count` (`SINGLE_PAYMENT` chega com 1 parcela); se `installmentAmountCents` vier, recalcula a taxa com `rateFromInstallment` e passa o valor fixo; **passo de arredondamento fixo `cents(500n)`** (não usa o `roundingStepCents` do contrato); retorna `{ interest, total, installmentAmount, monthlyRate, schedule }`.
- `simulateOpenEnded(request, disbursementDate)`: exige `fixedInstallmentCents`; devolve `firstPeriodInterest` e `projections` por base (`CURRENT_BALANCE` e `BASE_DEBT`) via `projectOpenEnded`; passo também fixo `500n`.
- `SimulateLoanRequest`: mesmos nomes de campo do detalhe, então o adaptador contrato→pedido é um mapeamento direto.

**Ativação no backend**: gera parcelas com `generateSchedule(scheduleInputOf(loan, disbursedAt))` (função não exportada em `loans-service.ts:1013-1035`): usa o type real (`INSTALLMENT` com `count` ou `SINGLE_PAYMENT`), taxa gravada, `roundingStep = row.roundingStepCents`, `installmentAmount` se houver. Contrato sem prazo usa `dueOpenEndedInstallments` na ativação (só as parcelas já devidas).

**Risco de divergência de arredondamento**: *default terms* têm `roundingStepCents = 500` (igual ao `500n` do `simulate`); mas são dois literais independentes. A RFC decide: o adaptador deve passar `roundingStepCents` do contrato. Como `simulate` não aceita o passo hoje, propõe-se adicionar parâmetro opcional `roundingStep` (padrão `500n`, simulação intocada) — **recomendação do tech lead**.

**UI atual**:
- `LoanDetailView` (server component filho): resumo com cards (Valor emprestado, Juros, Total, Pago, Desconto, Saldo devedor), `DataTable` de parcelas, botão "Registrar pagamento" condicionado a `acceptsPayment(loan.status)`.
- Página (`apps/web/app/(admin)/emprestimos/[id]/page.tsx`): server component; renderiza `LoanDetailView` + `LoanDraftActions` com `today={todayInBrt(new Date())}`.
- `LoanDraftActions` (client component): estado local `disbursedAt` inicial `today`, campo "Data do desembolso", conta, botões Ativar/Cancelar.
- Para a prévia reagir à data, é preciso **levantar o estado** (ex.: um componente client que envolve prévia + ações, ou callback `onDisbursementDateChange`).

**`acceptsPayment`** (`payment-actions.ts:52-54`): aceita `DRAFT`, `ACTIVE`, `WRITTEN_OFF` (RN-R09, E11 D6). Único uso em produção: `loan-detail-view.tsx:75`. `allocation-preview-view.tsx` não usa `acceptsPayment` (só trata `deferred` em `DRAFT`) e a página `pagamento/page.tsx` não filtra por `DRAFT`.
- **Decisão**: esconder o botão só no `LoanDetailView` (condição extra `status !== "DRAFT"`), mantendo `acceptsPayment` e seu teste; o link direto `/pagamento` continua existindo (fora de escopo bloquear a rota). Registrado como decisão e risco/pergunta.

**Testes**: web usa Vitest (`pnpm test`); já existem `simulation.test.ts` e `simulation-form*.test.ts`. Sem teste de tela (ADR-0017, emenda 19/11); testes só de lógica pura. O backend não pode ser importado do web (apps separados); o cálculo comum está em `@pilla/finance` (`generateSchedule`).

**Garantia de igualdade (obrigatória)**: teste de função pura em `apps/web/lib/loan-draft-preview.test.ts` que, para tabela de contratos (INSTALLMENT pela taxa, INSTALLMENT pela parcela, SINGLE_PAYMENT com `installmentCount` gravado ≠ 1, periodicidades `DAY 7/15` e `MONTH 1/2`, `firstDueDate` em fim de mês), monta o resultado da prévia e compara linha a linha com `generateSchedule` alimentado exatamente como `scheduleInputOf` faz (mesmas entradas, mesmo `roundingStepCents`). Limitação reconhecida: a montagem do input do backend é replicada no teste; o ideal futuro é promover o mapeamento contrato→`ScheduleInput` para `@pilla/finance` e usá-lo nos dois lados (registrado como não-objetivo/evolução).

**Contrato sem prazo (`INTEREST_ONLY`)**: a prévia mostra parcela fixa, taxa, juros do primeiro período (`firstPeriodInterest`), ∞ no nº de parcelas/períodos, sem cronograma completo; Saldo devedor = principal + texto "juros mensais"; Total/juros totais não existem (mostrar "—"). Na ativação só entram parcelas devidas, então não há cronograma finito para comparar; o teste de igualdade do ramo openEnded compara `firstPeriodInterest` com o cálculo de `dueOpenEndedInstallments` da 1ª parcela se aplicável, senão apenas valida o ramo.

**Exibição**:
- Pago = R$ 0,00; Saldo = total previsto; badge "Previsão".
- Cronograma previsto na `DataTable` com colunas Nº, Vencimento, Principal, Juros, Parcela (as colunas gravadas de "Pago/Em aberto/Encargos" não se aplicam à prévia).
- Taxa ao mês em % com 2 casas em todos os status (usar `monthlyInterestRateBps`).
- Erro do motor (ex.: 1º vencimento ≤ data de desembolso, RN-C04; `ScheduleError`) não pode quebrar a tela: a prévia fica indisponível com aviso em pt-BR (ex.: quando o Joel escolhe data de desembolso ≥ 1º vencimento a ativação também recusa com `FIRST_DUE_DATE_BEFORE_DISBURSEMENT`).

**Segurança de tipos**: sem `any`, sem `eslint-disable`; dinheiro em centavos (`bigint`/`Cents` no motor; `number` nas respostas); proibido `float`.

## 3. Proposta

### 3.1 Desenho da função pura `previa`

**Local**: `apps/web/lib/loan-draft-preview.ts` (novo arquivo) + `apps/web/lib/loan-draft-preview.test.ts`.

**Assinatura (em prosa)**:
```typescript
function buildPreviewInput(loan: LoanDetailResponse, disbursementDate: IsoDate): SimulateLoanRequest
function preview(loan: LoanDetailResponse, disbursementDate: IsoDate): PreviewResult
```

**Entrada**: `LoanDetailResponse` em status `DRAFT` + data de desembolso (ISO string, vinda do estado de `LoanDraftActions`).

**Saída**: união discriminada por ramo:
```typescript
type PreviewResult =
  | { kind: "CLOSED"; interest: Cents; total: Cents; installmentAmount: Cents; monthlyRate: Bps; schedule: readonly ScheduledInstallment[] }
  | { kind: "OPEN_ENDED"; fixedInstallment: Cents; monthlyRate: Bps; firstPeriodInterest: Cents; projections: Record<InterestBase, OpenEndedProjection> }
  | { kind: "ERROR"; message: string } // ex.: "Data do desembolso deve ser anterior ao 1º vencimento"
```

**Ramos**:
1. **INSTALLMENT pela taxa** (`monthlyInterestRateBps` presente, `installmentAmountCents` nulo): chama `simulate` com `installmentCount` do contrato.
2. **INSTALLMENT pela parcela** (`installmentAmountCents` presente): chama `simulate`; a taxa devolvida (`monthlyRate`) é a calculada para exibição.
3. **SINGLE_PAYMENT**: o adaptador força `installmentCount = 1`, qualquer que seja o valor gravado (o backend faz o mesmo em `countOf`, `loan-pricing.ts`); mesmo caminho do `INSTALLMENT`.
4. **INTEREST_ONLY** (`type === "INTEREST_ONLY"`): chama `simulateOpenEnded` com `fixedInstallmentCents` do contrato; devolve `firstPeriodInterest`, `projections` (A e B), taxa e parcela fixa.

**Adaptador `buildPreviewInput`** (mapeamento direto, campos iguais):
```typescript
{
  type: loan.type,
  principalCents: loan.principalCents,
  monthlyInterestRateBps: loan.monthlyInterestRateBps,
  installmentAmountCents: loan.installmentAmountCents ?? undefined,
  installmentCount: (SINGLE_PAYMENT → 1; senão loan.installmentCount ?? undefined),
  fixedInstallmentCents: loan.fixedInstallmentCents ?? undefined,
  frequency: loan.frequency,
  firstDueDate: loan.firstDueDate,
}
```
**Ponto crítico — `roundingStepCents`**: o contrato traz `loan.roundingStepCents`. O `simulate`/`simulateOpenEnded` hoje usam `cents(500n)` hardcoded. **Proposta**: adicionar parâmetro opcional `roundingStep?: Cents` (padrão `cents(500n)`) em ambas as funções; o adaptador passa `loan.roundingStepCents`. Assim a simulação pura continua intocada (testes existentes passam) e a prévia usa o passo do contrato, eliminando o risco de divergência futura.

**Tratamento de erro**: `simulate`/`simulateOpenEnded` deixam erros do motor subirem (`DueDateError`, `ScheduleError`). Antes de chamar o motor, `preview` confere `firstDueDate <= disbursementDate` (como a tela de simulação faz em `loan-simulation.tsx:83`) e devolve o erro sem lançar; `ScheduleError` e demais erros do motor também são capturados. Devolve `{ kind: "ERROR", message: "..." }` com texto em pt-BR (ex.: "A data de desembolso deve ser anterior ao primeiro vencimento"). A UI mostra o aviso e esconde o cronograma.

### 3.2 Ponto de integração na UI

**Problema**: `LoanDetailView` é server component; `LoanDraftActions` é client component com estado local `disbursedAt`. A prévia precisa reagir à mudança da data.

**Solução escolhida**: criar um **novo componente client `LoanDraftPreview`** que envolve a prévia e recebe `disbursedAt` via props (vindo do estado levantado). O componente client pai (novo ou `LoanDraftActions` expandido) mantém o estado `disbursedAt` e passa para ambos. Alternativa considerada (callback `onDisbursementDateChange`) descartada por acoplamento inverso.

**Estrutura sugerida**:
1. Novo componente client `LoanDraftPreview({ loan, disbursedAt })` em `apps/web/components/loans/loan-draft-preview.tsx`: chama `preview(loan, disbursedAt)` e renderiza:
   - Cards de resumo (Pago = R$ 0,00; Saldo = total previsto ou principal + "juros mensais"; badge "Previsão"; taxa ao mês).
   - `DataTable` com colunas Nº, Vencimento, Principal, Juros, Parcela (ramo `CLOSED`) ou painel com parcela fixa, taxa, juros do 1º período, ∞ parcelas (ramo `OPEN_ENDED`).
   - Aviso de erro se `kind === "ERROR"`.
2. Levantar o estado `disbursedAt` para um wrapper client (ex.: `LoanDraftPreviewWrapper` ou estender `LoanDraftActions` para exportar o estado via context/props). A página server continua igual; o wrapper client é renderizado dentro do `children` do `LoanDetailView`.
3. Em `LoanDetailView`, no bloco do botão "Registrar pagamento" (linha 75-79), adicionar a condição extra `status !== "DRAFT"` ao lado de `acceptsPayment`.
   Isso esconde o botão só ali; `acceptsPayment` e seu teste ficam intactos; rota `/pagamento` continua acessível (fora de escopo).

### 3.3 Garantia de igualdade (teste obrigatório)

Arquivo: `apps/web/lib/loan-draft-preview.test.ts`.

**Cenários (tabela de contratos)**:
| Caso | type | Pela taxa/parcela | installmentCount | frequency | firstDueDate |
|---|---|---|---|---|---|
| 1 | INSTALLMENT | taxa | 6 | MONTH 1 | 2026-12-14 |
| 2 | INSTALLMENT | parcela | 4 | MONTH 1 | 2026-12-10 |
| 3 | SINGLE_PAYMENT | taxa | gravado ≠ 1 (ex.: 3); o adaptador força 1 | MONTH 1 | 2026-12-14 |
| 4 | INSTALLMENT | taxa | 10 | DAY 7 | fim de mês (ex.: 2026-10-31) |
| 5 | INSTALLMENT | taxa | 5 | DAY 15 | 2026-11-15 |
| 6 | INSTALLMENT | parcela | 3 | MONTH 2 | 2026-12-15 |

Para cada caso:
1. Monta `LoanDetailResponse` mínimo com os campos do contrato.
2. Chama `preview(loan, disbursementDate)` (com `disbursementDate` anterior ao `firstDueDate`).
3. Reconstrói o `ScheduleInput` exatamente como `scheduleInputOf` faz no backend (mesma lógica de mapeamento, mesmo `roundingStepCents` do contrato).
4. Chama `generateSchedule` de `@pilla/finance` com esse input.
5. Compara linha a linha: `number`, `dueDate`, `principal`, `interest`, `total` (todos `Cents`/`bigint`).
6. Verifica `interest`, `total`, `installmentAmount`, `monthlyRate` idênticos.

**Ramo `OPEN_ENDED`** (`INTEREST_ONLY`):
- Compara `firstPeriodInterest` da prévia com `firstPeriodInterest(terms("CURRENT_BALANCE"))` do motor (mesmas entradas).
- Se `dueOpenEndedInstallments` gerar a 1ª parcela (data de desembolso < 1º vencimento), compara os juros da 1ª parcela com `firstPeriodInterest`; senão, apenas valida que o ramo devolve os campos esperados.

**Limitação registrada**: o mapeamento contrato→`ScheduleInput` é replicado no teste; não-objetivo promover para `@pilla/finance` agora (evolução futura).

### 3.4 Exibição — detalhes

**Resumo (cards)**:
- "Valor emprestado" = `principalCents` (já vem do contrato).
- "Juros" = `interest` (ramo `CLOSED`) ou "—" (ramo `OPEN_ENDED`).
- "Total" = `total` (ramo `CLOSED`) ou "—" (ramo `OPEN_ENDED`).
- "Pago" = R$ 0,00 (fixo em `DRAFT`).
- "Desconto concedido" = não mostra (só se `discountCents > 0`, que em `DRAFT` é 0).
- "Saldo devedor" = `total` (ramo `CLOSED`) ou `principalCents` + texto "juros mensais" (ramo `OPEN_ENDED`).
- Badge "Previsão" ao lado do título do resumo.
- Taxa ao mês: formatada como na simulação (`formatReais(cents(bps))` + "%", sem aritmética de ponto flutuante), um card novo "Taxa ao mês" no resumo de `LoanDetailView` em **todos** os status (usa `monthlyInterestRateBps`).
- Em `DRAFT`, `LoanDetailView` deixa de mostrar seus cards Juros/Total/Saldo devedor e a tabela "Sem parcelas." (valores gravados, hoje zerados); quem mostra os valores é o painel de prévia, passado como `children` pela página, para não haver número zerado ao lado do previsto.

**Cronograma (DataTable)**:
- Ramo `CLOSED`: colunas Nº, Vencimento, Principal, Juros, Parcela (valores de `schedule`).
- Ramo `OPEN_ENDED`: sem `DataTable`; painel com "Parcela fixa", "Taxa ao mês", "Juros do 1º período", "Nº de parcelas: ∞".

**Erro**: se `kind === "ERROR"`, mostra `Alert` com a mensagem; cards mostram "—"; `DataTable` vazio com texto "Prévia indisponível: {message}".

## 4. Casos de teste / critérios

### Lógica pura (`loan-draft-preview.test.ts`)
- [ ] Cenários da tabela (6 contratos fechados) produzem prévia idêntica a `generateSchedule` (mesmo `roundingStepCents` do contrato).
- [ ] `INTEREST_ONLY`: `firstPeriodInterest` bate com motor; projeções A e B presentes.
- [ ] Erro de motor (desembolso ≥ 1º vencimento) devolve `kind: "ERROR"` com mensagem pt-BR; não lança.
- [ ] Taxa ao mês exibida = `monthlyInterestRateBps` do contrato (pela taxa) ou calculada (pela parcela).
- [ ] `SINGLE_PAYMENT` com `installmentCount = 1` gravado: cronograma de 1 linha.
- [ ] Periodicidades `DAY 7`, `DAY 15`, `MONTH 1`, `MONTH 2` cobertas.
- [ ] `firstDueDate` em fim de mês (ex.: 31/01) não quebra.

### Verificação manual de tela (sem teste de tela, ADR-0017 emenda 19/11)
- [ ] Rascunho parcelado, por parcela, pagamento único e sem prazo mostram a prévia (CA-DC-00 a CA-DC-05); Pago = R$ 0,00 e Saldo devedor conforme RF-109 (CA-DC-07).
- [ ] Mudar a "Data do desembolso" recalcula cronograma e vencimentos sem recarregar (CA-DC-10).
- [ ] "Registrar pagamento" não aparece em `DRAFT` e aparece em `ACTIVE` (CA-DC-11).
- [ ] Taxa ao mês aparece nos demais status (CA-DC-09).

### Lógica existente que não pode mudar
- [ ] `payment-actions.test.ts` (`acceptsPayment` aceita `DRAFT`) e `simulation.test.ts` continuam passando.

### Não-funcionais
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm depcruise` passam.
- [ ] Sem `any`, `@ts-ignore`, `eslint-disable`, `.only/.skip`, `console.`, TODO sem ID.
- [ ] Dinheiro em centavos (`bigint`/`Cents` no motor; `number` nas respostas); sem `float`.

## 5. Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Chamar API `/loans/simulate` a cada mudança de data | Latência, rede, desnecessário: todos os dados já estão no `LoanDetailResponse` (ADR-0013, RF-10). |
| Estender `simulate` para aceitar `roundingStep` **obrigatório** | Quebraria simulação pura existente (testes, tela de simulação). Parâmetro opcional com padrão `500n` mantém compatibilidade. |
| Compor `generateSchedule` direto na prévia (pular `simulate`) | Duplicaria lógica de decisão taxa/parcela, openEnded, SINGLE_PAYMENT. `simulate`/`simulateOpenEnded` já encapsulam isso. |
| Callback `onDisbursementDateChange` de `LoanDraftActions` para o pai server | Inversão de dependência; server component não pode receber callback de client. Levantar estado no client wrapper é o padrão Next.js. |
| Bloquear rota `/pagamento` para `DRAFT` no backend/middleware | Fora de escopo do PRD; decisão do Joel: só esconder o botão na UI principal. |
| Teste de tela (Playwright/Cypress) | ADR-0017 emenda 19/11: sem teste de tela neste projeto; só lógica pura. |
| Promover `scheduleInputOf` para `@pilla/finance` agora | Não-objetivo; registrada como evolução futura. O teste replica o mapeamento para garantir igualdade hoje. |

## 6. Questões abertas

1. **Wrapper client** — Decidido: novo componente client `LoanDraftPreviewWrapper` guarda `disbursedAt` e renderiza `LoanDraftPreview` + `LoanDraftActions` (esta passa a receber `disbursedAt` e `onDisbursedAtChange` por props). A página o passa como `children` do `LoanDetailView`.

2. **Texto do aviso** quando `disbursedAt >= firstDueDate`: reaproveitar o texto de `loan-simulation.tsx:153` ("O 1º vencimento (…) deve ser posterior à data do desembolso…") adaptado; detalhe de implementação.

3. **Formato da taxa ao mês** — Decidido: 2 casas (`6,33%`), como a simulação.

## 7. Riscos

- **Divergência de arredondamento**: se o parâmetro `roundingStep` não for adicionado a `simulate`/`simulateOpenEnded`, a prévia pode divergir do backend quando `roundingStepCents` do contrato ≠ 500. Mitigação: implementar o parâmetro opcional (recomendado).
- **Botão "Registrar pagamento" acessível via URL direta**: a decisão de só esconder no `LoanDetailView` mantém a rota `/pagamento` aberta para `DRAFT`. Se o Joel quiser bloquear no futuro, será RFC separada.
- **Replicação do mapeamento no teste**: se `scheduleInputOf` mudar no backend, o teste de igualdade pode dar falso negativo. Mitigação: teste falha → avisa para sincronizar; evolução futura promove o mapeamento para `@pilla/finance`.
- **Estado levantado**: se o wrapper client não for bem isolado, pode causar hidratação incorreta. Usar `'use client'` no wrapper e passar `loan` (serializável) como prop.

## 8. Não-objetivos

- Mudar API (`GET /loans/{id}` ou `POST /loans/simulate`).
- Gravar parcelas na criação do contrato.
- Alterar `@pilla/finance` (o parâmetro opcional `roundingStep` entra só em `apps/web/lib/simulation.ts`).
- Bloquear a rota `/pagamento` para `DRAFT`.
- Teste de tela (E2E/visual ou de componente).
- Promover mapeamento contrato→`ScheduleInput` para `@pilla/finance` (evolução futura).
- Alterar `acceptsPayment` ou seu teste.

## 9. Lista de arquivos prováveis (só nomes)

- `apps/web/lib/loan-draft-preview.ts` (novo — função pura `preview` + `buildPreviewInput`)
- `apps/web/lib/loan-draft-preview.test.ts` (novo — teste de igualdade obrigatório)
- `apps/web/lib/simulation.ts` (alteração: parâmetro opcional `roundingStep` em `simulate` e `simulateOpenEnded`)
- `apps/web/components/loans/loan-draft-preview.tsx` (novo — componente client de exibição da prévia)
- `apps/web/components/loans/loan-draft-preview-wrapper.tsx` (novo — wrapper client com estado `disbursedAt` levantado)
- `apps/web/components/loans/loan-detail-view.tsx` (alteração: condição extra `status !== "DRAFT"` no botão "Registrar pagamento"; card "Taxa ao mês"; em `DRAFT` não mostra os cards Juros/Total/Saldo nem a tabela de parcelas gravadas)
- `apps/web/components/loans/loan-draft-actions.tsx` (alteração: pode perder o estado local `disbursedAt` se o wrapper assumir; ou receber `disbursedAt`/`onChange` como props)
- `apps/web/app/(admin)/emprestimos/[id]/page.tsx` (alteração pequena: em `DRAFT` renderiza `LoanDraftPreviewWrapper` no lugar de `LoanDraftActions` solto)
- `docs/glossario.md` (alteração: adicionar "Prévia" → `Preview` / `loanDraftPreview` se termo novo)

## 10. Perguntas em aberto

- Nenhuma: as três questões acima estão decididas.