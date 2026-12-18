# PRD-005 — Contrato com parcelas fixas e reforços programados

| Campo      | Valor                                                                                                                                                                                                         |
|------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Status     | Rascunho                                                                                                                                                                                                      |
| Dono       | Joel                                                                                                                                                                                                          |
| Criado     | 2026-12-18                                                                                                                                                                                                    |
| Relacionados | [PRD-001](../prd/PRD-001-mvp-gestao-emprestimos.md), [PRD-003](../prd/PRD-003-dados-calculados-contrato-rascunho.md), [PRD-004](../prd/PRD-004-tabela-simulacao-layout-padrao.md), [RFC-002](../rfc/RFC-002-motor-de-calculo-financeiro.md), [RFC-004](../rfc/RFC-004-api-e-eventos.md), [RFC-006](../rfc/RFC-006-juros-mensais-com-reforco.md), [ADR-0004](../adr/0004-dinheiro-em-centavos.md), [ADR-0005](../adr/0005-valores-derivados.md), [ADR-0008](../adr/0008-condicoes-congeladas-no-contrato.md), [ADR-0012](../adr/0012-idioma-codigo-ingles-docs-portugues.md), [ADR-0017](../adr/0017-estrategia-de-testes.md), [ADR-0023](../adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md) |

---

## 1. Problema

O Joel não consegue cadastrar o seguinte contrato real: empréstimo de **R$ 10.000,00** para quitação em **6 parcelas fixas de R$ 2.000,00**, com **reforços de R$ 1.330,00 a cada 2 meses (2º, 4º e 6º mês)**, totalizando **R$ 15.990,00**.

Foi tentado cadastrar como "Juros mensais com reforço" (`INTEREST_ONLY`), taxa 10% a.m., parcela fixa R$ 2.000,00, base A (saldo atual), mensal, 1º vencimento 20/12/2026, multa 2%, mora 1% a.m., carência 5 dias. Não há mensagem de erro: o produto não tem como representar o contrato (não há validação que rejeite; falta o conceito).

### Cenário numérico (conferido)

| Mês | Parcela fixa | Reforço | Total do mês |
|-----|--------------|---------|--------------|
| 1   | R$ 2.000,00  | —       | R$ 2.000,00  |
| 2   | R$ 2.000,00  | R$ 1.330,00 | R$ 3.330,00  |
| 3   | R$ 2.000,00  | —       | R$ 2.000,00  |
| 4   | R$ 2.000,00  | R$ 1.330,00 | R$ 3.330,00  |
| 5   | R$ 2.000,00  | —       | R$ 2.000,00  |
| 6   | R$ 2.000,00  | R$ 1.330,00 | R$ 3.330,00  |
| **Total** | **R$ 12.000,00** | **R$ 3.990,00** | **R$ 15.990,00** |

- Principal: R$ 10.000,00
- Juros implícitos: R$ 15.990,00 − R$ 10.000,00 = **R$ 5.990,00** (≈ 59,9% do principal em 6 meses, ≈ 9,98% ao mês simples)

### Hipótese de origem dos valores (a confirmar com o Joel)

O Joel pode ter partido de juros simples flat de 10% a.m. × 6 meses = R$ 6.000,00 → total R$ 16.000,00; sobram R$ 4.000,00 além das parcelas de R$ 12.000,00; dividido em 3 reforços = R$ 1.333,33, arredondado para baixo a R$ 1.330,00 → total R$ 15.990,00.

### Por que não dá para cadastrar hoje (causa provável)

1. **`INTEREST_ONLY` não aceita prazo e o reforço não é programável**: mesmo cadastrando R$ 2.000,00 fixos, o cronograma gerado é o aberto do RFC-006 (apenas parcela fixa, sem reforço). Conferido com `projectOpenEnded` (passo R$ 5, principal R$ 10.000,00, 10% a.m., parcela fixa R$ 2.000,00, sem reforço): base A quita em 8 parcelas com R$ 4.565,00 de juros (total R$ 14.565,00); base B quita em 10 parcelas com R$ 10.000,00 de juros (total R$ 20.000,00). Nenhum dos dois fecha R$ 15.990,00 em 6 parcelas. Depois de registrar reforços avulsos de R$ 1.330,00 em A, o contrato quita antes do 6º mês (a taxa reduz os juros a cada reforço).

2. **`INSTALLMENT` (parcelado) só tem parcelas iguais** (taxa OU valor da parcela): 6 × R$ 2.000,00 = R$ 12.000,00, juros R$ 2.000,00; não há onde informar reforços de R$ 1.330,00 nos meses 2, 4 e 6.

3. **Os juros do contrato desejado (R$ 5.990,00) não decorrem da taxa de 10% a.m.** aplicada pelo motor em nenhuma das duas modalidades: o Joel combinou parcelas e reforços (total fechado), a taxa é só referência (≈ 9,98% a.m. simples). O produto hoje não tem "contrato definido pelos pagamentos" com reforços programados, só "pela taxa" ou "pelo valor da parcela uniforme" (já existe `rateFromInstallment` em `@pilla/finance` para a taxa implícita no caso uniforme, `simulate-loan.ts:18`).

4. **`CUSTOM` existe no banco** (`apps/api/src/lending/infra/schema.ts:83`) e no glossário ("Personalizado"), mas `loanTypeSchema` (`simulate-loan.ts:10`) só aceita `INSTALLMENT`, `SINGLE_PAYMENT`, `INTEREST_ONLY`; não é criável pela API/tela hoje. `schedule.ts:32-35` diz que CUSTOM tem parcelas informadas manualmente (RFC-002 §3.4).

---

## 2. Objetivo

Permitir cadastrar, simular, ativar e cobrar contrato com **N parcelas fixas e reforços programados com total fechado**. O contrato é definido pelas parcelas e reforços combinados no cadastro (valor da parcela fixa, valor do reforço, periodicidade/posições dos reforços, número total de parcelas), gerando um cronograma determinístico onde cada mês soma a parcela fixa mais o reforço do mês (se houver). Os juros são implícitos (total − principal) e a taxa equivalente é exibida apenas como referência. O reforço programado é cobrado e baixado como parcela normal, com encargos de multa/mora aplicáveis.

---

## 3. Escopo e fora de escopo

### Incluído

- Nova modalidade de contrato (ou extensão de `INSTALLMENT` / ativação de `CUSTOM`) com campos de reforço programado: valor do reforço, a cada quantos períodos (ex.: a cada 2 meses) **ou** lista de posições dos reforços (ex.: meses 2, 4, 6).
- Cadastro, simulação (mesmo formato da tela Simulação, PRD-004), ativação e cobrança.
- Geração das parcelas e dos reforços como linhas do cronograma (valores a cobrar no vencimento), com datas de vencimento pela periodicidade do contrato.
- Juros implícitos e taxa equivalente exibidos na simulação e no detalhe do contrato (somente leitura).
- Rascunho com previsão calculada no navegador (igual ao PRD-003: sem gravar parcelas na criação).
- Edição de rascunho (campos de reforço programado editáveis enquanto `DRAFT`).
- Ativação gera todas as parcelas do cronograma (com reforços embutidos nos valores de cada vencimento).
- Reforço programado cobrado e baixado como parcela normal: vencimento único por mês (parcela fixa + reforço do mês), encargos de multa/mora sobre o valor total em aberto daquele vencimento.
- Dinheiro em centavos inteiros e juros implícitos (total − principal), sem arredondamento ao passo dos valores informados (RN-CP02).
- Coerência com RN-C21 a C27 do RFC-006 (o reforço avulso do `INTEREST_ONLY` continua existindo e convive; este PRD trata de reforço **programado** em contrato com prazo fixo).

### Fora de escopo

- Reforço avulso do RFC-006 (continua como está para `INTEREST_ONLY`).
- Portal do cliente (reforço programado no portal, se necessário, será outro PRD/RFC).
- Renovação deste tipo de contrato.
- Baixa como perda específica (usa a existente).
- Relatórios/tesouraria que somam parcelas (ajuste posterior se necessário).
- Edição de contrato ativo com reforço programado (regra geral: ativo não edita; renegociar — ADR-0022, RN-C06).

---

## 4. Requisitos funcionais

| ID | Requisito |
|----|-----------|
| **RF-200** | Cadastrar contrato com modalidade "Parcelado com reforços programados" (ou equivalente), informando: principal, taxa de referência (opcional, só para exibição), parcela fixa (`fixedInstallmentCents`), número de parcelas (`installmentCount`), periodicidade, 1º vencimento, valor do reforço programado (`scheduledPrepaymentCents`), periodicidade do reforço (`prepaymentEveryPeriods`) **ou** lista de posições dos reforços (`prepaymentPositions: number[]`), multa, mora, carência, passo de arredondamento. |
| **RF-201** | Validar no cadastro: `installmentCount > 0`; `fixedInstallmentCents > 0`; `scheduledPrepaymentCents > 0`; `prepaymentEveryPeriods > 0` **xor** `prepaymentPositions` não vazio; posições válidas (1 ≤ posição ≤ `installmentCount`, sem duplicatas); soma das parcelas fixas + soma dos reforços = total do contrato; total > principal. |
| **RF-202** | Simular contrato (`POST /loans/simulate` aceita a nova modalidade): devolve cronograma com N linhas, cada linha contendo nº, vencimento, parcela fixa, reforço (0 ou valor), total do mês, principal do mês e juros do mês (RN-CP03). Juros implícitos total e taxa equivalente (% a.m. simples) no resumo. Mesma tabela `DataTable` da simulação (PRD-004). |
| **RF-203** | No rascunho (`DRAFT`), a prévia é calculada no navegador reaproveitando a função de simulação (igual PRD-003 RF-100 a RF-108), sem gravar parcelas nem chamar API extra. |
| **RF-204** | Editar rascunho: todos os campos do RF-200 editáveis enquanto status `DRAFT`; prévia recalcula na tela. |
| **RF-205** | Ativar (`POST /loans/{id}/activate` com `disbursedAt`): gera e grava **todas** as parcelas do cronograma (N linhas em `lending.installments`), cada uma com `totalCents = fixedInstallmentCents + (reforço do mês)`, `principalCents` e `interestCents` calculados pela regra de divisão (ver §5), `dueDate` pela periodicidade. Parcela gravada não muda (ADR-0006). |
| **RF-206** | Detalhe do contrato (`GET /loans/{id}`) em qualquer status: mostra campos do reforço programado, cronograma gravado (em `ACTIVE` em diante) ou previsto (em `DRAFT`), juros implícitos total, taxa equivalente, total a receber. |
| **RF-207** | Cobrança: o reforço programado **não** gera `PaymentKind = PREPAYMENT` nem alocação sem parcela. É cobrado junto com a parcela fixa no mesmo vencimento (uma única linha por mês), baixado como pagamento `REGULAR` alocado nessa parcela (encargos → juros → principal, RN-R02). Multa e mora incidem sobre o valor total em aberto do vencimento. |
| **RF-208** | Quitação antecipada (`payoffAmount`): soma do principal e juros em aberto das parcelas gravadas + encargos; nenhum juro futuro (coerente com RN-C08/RN-C26). |
| **RF-209** | Renegociar: permite mudar para esta modalidade ou sair dela; principal do novo contrato inclui o principal em aberto das parcelas + reforços programados ainda não vencidos (conforme `rolloverFigures` existente). |
| **RF-210** | Teste automático em função pura de `@pilla/finance` (nova função ou extensão de `generateSchedule`) que recebe os termos do contrato e devolve o cronograma completo (N parcelas com reforços embutidos), validando o cenário do Joel (6 parcelas, reforço a cada 2, valores 2.000/3.330/2.000/3.330/2.000/3.330, total 15.990, juros 5.990). Nenhum `float`. |

---

## 5. Regras de negócio

| ID | Regra |
|----|-------|
| **RN-CP01** | **Total do contrato** = `installmentCount × fixedInstallmentCents + (número de reforços) × scheduledPrepaymentCents`. Juros implícitos = Total − Principal. |
| **RN-CP02** | **Coerência com RN-C01/C02**: todos os valores em centavos inteiros (`bigint`, ADR-0004); nunca `float`. Os valores informados (parcela fixa, reforço) valem como estão: não são arredondados ao passo (RN-C03 vale só para contrato calculado pela taxa). |
| **RN-CP03** | **Divisão principal/juros em cada parcela** (mesmo padrão do contrato pela parcela, `generateSchedule` com `installmentAmount`, `schedule.ts:68-70`): `principal_k = splitEvenly(principal, n)[k]` e `juros_k = total_k − principal_k`, onde `total_k = parcela fixa + reforço do mês k`. Juros totais = Σ juros_k = total do contrato − principal. Não há saldo devedor decrescente com juros recalculados: os juros são os do total fechado, repartidos como nas parcelas de hoje. Alocação de pagamento: encargos → juros → principal (RN-R02). |
| **RN-CP04** | **Reforço programado não é `PREPAYMENT`**: não usa `PaymentKind = PREPAYMENT`, não gera alocação sem parcela, não reduz juros das parcelas futuras além do que a amortização daquela parcela já faz. É parte do valor fixo daquela parcela do cronograma. |
| **RN-CP05** | **Vencimento único por mês**: a parcela do mês `k` vence em `dueDate_k`; seu valor total = `fixedInstallmentCents + (k ∈ posiçõesDeReforço ? scheduledPrepaymentCents : 0)`. Não há data separada para o reforço. |
| **RN-CP06** | **Valor do reforço**: `scheduledPrepaymentCents` é o valor final somado à parcela do mês (ex.: R$ 1.330,00; o Joel arredondou 1.333,33 para baixo). O total fecha com o valor informado e a taxa equivalente (RN-CP10) é só consequência. |
| **RN-CP07** | **Contrato ativo não edita** (RN-C06): para alterar parcela fixa, valor/posições do reforço, nº de parcelas ou taxa equivalente → renegociar. |
| **RN-CP08** | **Coerência com RFC-006**: o reforço programado deste PRD é **distinto** do reforço avulso (`PREPAYMENT`) do `INTEREST_ONLY`. Eles convivem: `INTEREST_ONLY` continua aberto, sem prazo, com reforço avulso; esta modalidade tem prazo fixo, reforço programado no cadastro e parcela única por mês. |
| **RN-CP09** | **Campos congelados no contrato** (ADR-0008): `fixedInstallmentCents`, `installmentCount`, `scheduledPrepaymentCents`, `prepaymentEveryPeriods` ou `prepaymentPositions`, `equivalentRateBps`, `roundingStepCents`, `frequency`, `firstDueDate`, `lateFeeRate`, `lateInterestMonthlyRate`, `gracePeriodDays`. |
| **RN-CP10** | **Taxa equivalente** (só exibição, congelada como `equivalentRateBps`, ADR-0008): juros totais ÷ (principal × períodos), com os períodos de `periodsFor` (RN-C02), meio para cima: o mesmo cálculo de `rateFromInstallment` (`schedule.ts:103-116`) com o total fechado no lugar de parcela × n. No contrato do Joel: 5.990,00 ÷ (10.000,00 × 6) = 9,983% → 998 bps. |

---

## 6. Critérios de aceitação verificáveis

| ID | Cenário | Esperado |
|----|---------|----------|
| **CA-CP-00** | Cadastrar o contrato do Joel: principal R$ 10.000,00, 6 parcelas, parcela fixa R$ 2.000,00, reforço R$ 1.330,00 a cada 2 meses (posições 2, 4, 6), mensal, 1º venc. 20/12/2026, passo R$ 5, multa 2%, mora 1% a.m., carência 5 dias. | Cadastro aceito; simulação mostra 6 vencimentos mensais a partir de 20/12/2026 com valores: 2.000 / 3.330 / 2.000 / 3.330 / 2.000 / 3.330 = total R$ 15.990,00; juros R$ 5.990,00; taxa equivalente 998 bps (9,98% a.m. simples). |
| **CA-CP-01** | Simulação via `POST /loans/simulate` com os mesmos dados. | Resposta traz `installments` (6 itens) com colunas: nº, vencimento, parcela fixa, reforço, total, principal, juros; resumo com total a receber R$ 15.990,00, juros R$ 5.990,00, taxa equivalente ≈ 9,98% a.m.; tabela usa `DataTable` (PRD-004). |
| **CA-CP-02** | Detalhe do contrato em `DRAFT` (prévia no navegador). | Mostra os mesmos dados da simulação (RF-203), badge "Previsão", sem gravar parcelas (verificação: `lending.installments` vazia). |
| **CA-CP-03** | Ativar o contrato com `disbursedAt = 20/12/2026`. | Grava 6 parcelas em `lending.installments` com `dueDate` 20/12/2026 a 20/05/2027, `totalCents` = [200000, 333000, 200000, 333000, 200000, 333000], `principalCents` e `interestCents` pela RN-CP03, `equivalentRateBps` gravado no contrato. |
| **CA-CP-04** | Teste automático da função pura de `@pilla/finance` (RF-210). | Função recebe termos do CA-CP-00 e devolve cronograma idêntico ao da simulação e ativação; valores em centavos inteiros; nenhum `float`. |
| **CA-CP-05** | Pagamento da parcela 2 (venc. 20/01/2027, valor R$ 3.330,00) em dia, `REGULAR`. | Alocação: encargos 0 → juros (pela RN-CP03) → principal (resto); parcela fica `PAID`; saldo devedor reduzido pela amortização. Nenhum campo `prepaymentPrincipalCents` no evento `PaymentConfirmed`. |
| **CA-CP-06** | Pagamento da parcela 2 com 10 dias de atraso (multa 2%, mora 1% a.m.). | Encargos calculados sobre o total em aberto (R$ 3.330,00): multa 2% = R$ 66,60; mora 1% a.m. proporcional aos dias de atraso (valores exatos pelas regras de RN-E01, a conferir no teste); alocação: encargos → juros → principal. |
| **CA-CP-07** | Quitação antecipada após pagar 3 parcelas (até 20/02/2027). | `payoffAmount` = soma de principal + juros em aberto das parcelas 4, 5, 6 + encargos; nenhum juro futuro. |
| **CA-CP-08** | Tentar editar contrato `ACTIVE` (mudar parcela fixa ou reforço). | Recusado; orienta renegociar (RN-CP07). |
| **CA-CP-09** | Contrato `INTEREST_ONLY` (RFC-006) continua funcionando: cadastrar, simular, reforço avulso `PREPAYMENT` pelo portal. | Zero regressão nos testes existentes de `INTEREST_ONLY` (OE-01 a OE-28 do RFC-006). |
| **CA-CP-10** | Validações de cadastro (RF-201). | `installmentCount` inválido → erro; `fixedInstallmentCents` ≤ 0 → erro; `scheduledPrepaymentCents` ≤ 0 → erro; `prepaymentEveryPeriods` e `prepaymentPositions` ambos ausentes ou ambos presentes → erro; posição > `installmentCount` → erro; posição duplicada → erro; total ≤ principal → erro. |

Critérios de tela (CA-CP-00 a CA-CP-03, CA-CP-05 a CA-CP-06, CA-CP-08) são verificação manual (ADR-0017, emenda 19/11); CA-CP-04 e CA-CP-10 têm teste automático só na lógica pura.

---

## 7. Riscos

| Risco | Prob. | Impacto | Mitigação |
|-------|-------|---------|-----------|
| Conflito de conceito com a modalidade aberta do RFC-006 (`INTEREST_ONLY` + reforço avulso) e com ADR-0023 (parcelas por período, alocação sem parcela). | Alta | Alto | RN-CP08 explicita a distinção; nomes diferentes no glossário (`scheduledPrepayment` vs `prepayment`); testes de regressão do RFC-006 (CA-CP-09). |
| Migração de banco: novos campos na tabela `loans` e possivelmente nova tabela para posições de reforço (se lista flexível). | Média | Alto | Planejar migração só para frente (RFC-005 §8); `CHECK` constraints coerentes; validar que não há contratos desta modalidade em produção antes da migração. |
| Reuso do tipo `CUSTOM` (já no banco e glossário) vs. nova modalidade explícita. | Média | Médio | Pergunta #1 aberta; decisão na RFC antes de codar. |
| Portal do cliente: como mostrar/explicar o reforço programado (hoje só mostra parcela única por mês). | Baixa | Médio | Fora de escopo deste PRD; RFC futura se necessário. |
| Relatórios/tesouraria que somam parcelas: hoje somam `installments.totalCents`; com reforço embutido continua funcionando, mas a composição (fixo + reforço) some-se se houver necessidade de separar. | Baixa | Baixo | Campo `scheduledPrepaymentCents` na parcela gravada (opcional) para rastreabilidade; decidir na RFC. |
| RFC obrigatória pois altera RFC-002 (motor de cálculo), RFC-006 (modalidades), RFC-004 (API/eventos), RFC-005 (banco). | Certa | Alta | Próximo passo = RFC (§9). |
| Reforço informado arredondado (1.333,33 → 1.330,00) muda a taxa equivalente. | Média | Baixo | RN-CP06: vale o informado; a taxa equivalente é consequência (CA-CP-00). |
| Divisão principal/juros em parcela com reforço: pro rata vs. juros primeiro vs. reforço 100% principal. | Média | Alto | RN-CP03 define a divisão como no contrato pela parcela de hoje (`splitEvenly`, juros = total − principal). Testado no CA-CP-04/CA-CP-05. |

---

## 8. Perguntas em aberto

Decisões 1 a 5 (perguntas 1 a 5 e 7 abaixo) tomadas pelo agente em nome do Joel, ausente, em 2026-12-18; a confirmar. Adotadas: a recomendação de cada uma; 1.330,00 = (16.000 − 12.000) ÷ 3 arredondado para baixo, taxa de 10% referencial, contrato definido por parcelas e reforços com total fechado; nova modalidade; reforço junto da parcela no mesmo vencimento; principal igual e juros = total − principal; convive com o reforço avulso do RFC-006 e, depois de ativo, só renegociando.

| # | Pergunta (situação) | Recomendação / decisão adotada |
|---|----------|--------------|
| 1 | **[Decidido (decisão tomada pelo agente na ausência do Joel; a confirmar)]** **Nova modalidade (ex.: `INSTALLMENT_WITH_SCHEDULED_PREPAYMENT` / "Parcelado com reforços programados") ou estender `INSTALLMENT`, ou ativar `CUSTOM`?** | **Nova modalidade explícita** (ex.: `INSTALLMENT_SCHEDULED_PREPAYMENT` no enum `LoanType`, rótulo "Parcelado com reforços programados"). Motivos: `CUSTOM` hoje não é criável pela API/tela e semântica é "parcelas informadas manualmente" (RFC-002 §3.4), não "parcela fixa + reforço periódico". Estender `INSTALLMENT` misturaria dois conceitos distintos (parcelas uniformes vs. parcelas com reforço programado) e quebraria validações atuais (`hasRateXorInstallment`, `termsIssues`). Nova modalidade isola o escopo, permite validações próprias (RF-201) e convive limpo com `INTEREST_ONLY` (RFC-006). |
| 2 | **[Decidido (decisão tomada pelo agente na ausência do Joel; a confirmar)]** **O contrato é definido por quê: taxa (motor calcula os juros), pelas parcelas+reforços (total fechado, taxa implícita), ou os dois?** No caso do Joel a taxa 10% a.m. não produz R$ 5.990,00; qual é a verdade? | **Definido pelas parcelas + reforços (total fechado)**. A taxa informada no cadastro é **apenas referência** (ex.: "≈ 10% a.m.") e **não** é usada pelo motor para calcular os juros. O motor usa a **taxa equivalente implícita** (`equivalentRateBps`), calculada uma vez no cadastro/simulação como juros totais ÷ (principal × períodos) (RN-CP10) e congelada no contrato (RN-CP10, ADR-0008). A taxa de referência pode ser exibida na tela como "Taxa de referência: 10% a.m." e a taxa equivalente como "Taxa equivalente: 9,98% a.m. simples". |
| 3 | **[Decidido (decisão tomada pelo agente na ausência do Joel; a confirmar)]** **Os R$ 1.330,00 são pagos junto com a parcela de R$ 2.000,00 nos meses 2, 4, 6 (R$ 3.330,00 no mês) ou em data própria?** | **Junto, mesmo vencimento** (RN-CP05). Uma única linha por mês no cronograma, uma única cobrança, um único pagamento `REGULAR`. Simplifica portal, boleto/Pix, conciliação e alocação (encargos → juros → principal sobre o total). Data separada criaria duas cobranças no mesmo mês, complicaria multa/mora e fugiria do padrão de "parcela única por vencimento" do produto. |
| 4 | **[Decidido (decisão tomada pelo agente na ausência do Joel; a confirmar)]** **Como são divididos principal e juros em cada parcela/reforço (para saldo, multa e mora): pro rata, juros primeiro, ou reforço 100% principal? Qual a regra de arredondamento (hoje passo R$ 5; 1.333,33 → 1.330,00)?** | **Principal dividido por igual (`splitEvenly`) e juros = total da parcela − principal (RN-CP03), igual ao contrato pela parcela de hoje**. O reforço programado compõe o total daquele mês, sem tratamento separado. Sem arredondamento ao passo: os valores informados valem como estão (RN-CP02). O valor do reforço informado (`scheduledPrepaymentCents`) é o valor final que entra no total da parcela (RN-CP06); não há arredondamento automático do reforço. |
| 5 | **[Decidido (decisão tomada pelo agente na ausência do Joel; a confirmar)]** **O reforço programado pode ser antecipado/alterado depois de ativo (RN-C06: ativo não edita; renegociar)?** | **Não pode ser alterado no ativo**. Regra geral RN-C06: contrato ativo não edita; para mudar valor, posições ou nº de parcelas do reforço programado → renegociar (gera novo contrato com principal em aberto). Antecipação de pagamento do reforço = pagar a parcela daquele mês antes do vencimento (parcela total, fixa + reforço), o que já é permitido hoje (pagamento antecipado de parcela). Não há "antecipar só o reforço" separado. |
| 6 | **[Em aberto: não coberta pela decisão; seguir a recomendação até o Joel confirmar]** **Representação na tela (campos do formulário, tabela da simulação no DataTable padrão como no PRD-004).** | **Formulário (`new-loan-form.tsx`)**: nova opção no select Modalidade ("Parcelado com reforços programados"). Ao selecionar, mostra: parcela fixa (R$), nº de parcelas, **valor do reforço programado (R$)**, **periodicidade do reforço** (radio: "A cada N meses" → input número; "Meses específicos" → lista de números com validação 1..N, sem duplicatas). Demais campos iguais (taxa de referência opcional, base não aplica, multa, mora, carência, passo). **Simulação**: tabela `DataTable` com colunas Nº, Vencimento, Parcela fixa, Reforço, Total, Principal, Juros (7 colunas). Resumo: Valor emprestado, Taxa de referência, Taxa equivalente, Juros, Total, Parcela fixa, Reforço, Nº parcelas. Padrão visual PRD-004. |
| 7 | **[Decidido (decisão tomada pelo agente na ausência do Joel; a confirmar)]** **Esse contrato é distinto do reforço avulso do RFC-006 (que continua para juros mensais)? Convivem?** | **Sim, são distintos e convivem** (RN-CP08). `INTEREST_ONLY` = contrato aberto, sem prazo, parcela fixa ≥ juros do período, reforço **avulso** (`PREPAYMENT`) a qualquer momento, alocação sem parcela, reduz juros futuros. Esta modalidade = contrato **fechado** (N parcelas), parcela fixa + reforço **programado** no cadastro, uma parcela por mês, reforço embutido no valor da parcela, **não** usa `PREPAYMENT`, **não** gera alocação sem parcela, juros futuros não mudam além da amortização normal. Ambos existem no mesmo sistema para casos de uso diferentes. |

---

## 9. Próximo passo

RFC obrigatória (altera RFC-002, RFC-004, RFC-005, RFC-006). Próximo passo: redigir **RFC-009 — Contrato com parcelas fixas e reforços programados** detalhando: nova modalidade no enum `LoanType`, schemas de simulação/criação/ativação/detalhe, migração de banco (`loans` + campos de reforço programado, `installments` com campo opcional `scheduledPrepaymentCents` para rastreabilidade), função pura em `@pilla/finance` (`generateScheduleWithScheduledPrepayment` ou extensão de `generateSchedule`), alocação de pagamento (sem `PREPAYMENT`, parcela única), quitação, renegociação, eventos, portal (futuro), e plano de implementação por tarefas. Este rascunho não autoriza implementação.
