# PRD-003 — Dados calculados do contrato em rascunho

| Campo      | Valor                                                                                                                                                                                                         |
|------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Status     | Rascunho                                                                                                                                                                                                      |
| Dono       | Joel                                                                                                                                                                                                          |
| Criado     | 2026-12-18                                                                                                                                                                                                    |
| Relacionados | [PRD-001](../prd/PRD-001-mvp-gestao-emprestimos.md), [RFC-002](../rfc/RFC-002-motor-de-calculo-financeiro.md), [RFC-004](../rfc/RFC-004-api-e-eventos.md), [RFC-006](../rfc/RFC-006-juros-mensais-com-reforco.md), [ADR-0005](../adr/0005-valores-derivados.md), [ADR-0008](../adr/0008-condicoes-congeladas-no-contrato.md), [ADR-0012](../adr/0012-idioma-codigo-ingles-docs-portugues.md), [ADR-0017](../adr/0017-estrategia-de-testes.md), [ADR-0022](../adr/0022-edicao-de-contrato-ativo-sem-pagamento.md) |

---

## 1. Problema

Ao criar um contrato ele nasce em rascunho (status `DRAFT`). A tela de detalhe do rascunho (antes de publicar/ativar) mostra tudo zerado: sem percentual, sem juros a receber, sem total, parcelas vazias; só aparece o valor original do empréstimo. Deveria mostrar os dados calculados do contrato.

**Evidência (print do Joel, anexado):** contrato 2026-0005 (Danielle Fontoura Miranda, status Rascunho). Os cards mostram Valor emprestado R$ 10.000,00 e Juros, Total, Pago e Saldo devedor todos R$ 0,00. A tabela de parcelas mostra só o cabeçalho (Nº, Vencimento, Parcela, Pago, Em aberto, Encargos cobrados, Encargos pagos, Encargos em aberto, Situação) e "Sem parcelas.". Abaixo dos cards aparecem "Data do desembolso" (18/12/2026), "Conta de desembolso" e os botões Ativar e Cancelar. A taxa ao mês não aparece em nenhum lugar da tela. O topo mostra os botões Editar, Registrar pagamento e Pagamentos do contrato; "Registrar pagamento" aparece em rascunho, o que não deve acontecer (RF-121).

**Causa provável (levantada no código):**
- `apps/api/src/lending/application/loans-service.ts:343-390` (`create`): grava o contrato com status `"DRAFT"` e **não gera parcelas**.
- `apps/api/src/lending/application/loans-service.ts:581-625` (`activate`) e `:265-279` (`initialInstallments`): as parcelas só são geradas na ativação, com `generateSchedule(scheduleInputOf(loan, disbursedAt))` (`:1013-1035`), pois o cronograma depende da data de desembolso, informada só na ativação.
- `apps/api/src/lending/application/loan-assessment.ts:171-175` (`assessLoan`): `totalCents` e `interestCents` são somas das linhas de parcelas gravadas; em `DRAFT` não há linhas, então `total = 0`, juros `= 0` e `installments = []`.
- `apps/api/src/lending/application/loans-service.ts:788-830` (`detail`): devolve `totalCents`/`interestCents`/`installments` vindos do `assessLoan`; já devolve `monthlyInterestRateBps`, `installmentAmountCents`, `installmentCount`, `firstDueDate`, `frequency`, `principalCents` corretos (campos do contrato gravados).
- `apps/web/components/loans/loan-detail-view.tsx:55-62` (resumo: Valor emprestado, Juros, Total, Pago, Saldo devedor com `money(...)` de `loan.interestCents`/`totalCents`) e `:155-160` (DataTable de parcelas, "Sem parcelas." em rascunho). Esse componente não mostra a taxa (`monthlyInterestRateBps`) em nenhum lugar fora do bloco de juros mensais (`openEnded`, só `ACTIVE`).
- `apps/web/app/(admin)/emprestimos/[id]/page.tsx:1-47`: renderiza `LoanDetailView` + `LoanDraftActions` (`apps/web/components/loans/loan-draft-actions.tsx`, pede data de desembolso `disbursedAt`, padrão hoje, e conta).
- Cálculo no navegador já existe para a simulação: `apps/web/lib/simulation.ts` (`simulate`), usando `generateSchedule` de `@pilla/finance`. Há também contrato aberto sem prazo (`openEnded`, `INTEREST_ONLY`/juros mensais) com cálculo próprio (`projectOpenEnded`), e contratos pela parcela (`installmentAmountCents`) e pagamento único (`SINGLE_PAYMENT`).
- Schema da resposta: `packages/schemas/src/api/lending/` (`create-loan.ts`, `loanDetailResponse`).
- O `loanDetailResponse` (`packages/schemas/src/api/lending/loan-views.ts:93-130`) **já devolve os termos necessários para o cálculo no navegador**: `type`, `principalCents`, `monthlyInterestRateBps`, `installmentAmountCents`, `installmentCount`, `fixedInstallmentCents`, `interestBase`, `frequency`, `firstDueDate`, `roundingStepCents`. Não falta campo. (O bloco `openEnded` vem nulo em rascunho, mas as funções de simulação sem prazo, `simulateOpenEnded` em `apps/web/lib/simulation.ts:102`, partem dos termos acima.)
- `apps/web/components/payments/payment-actions.ts:53`: `acceptsPayment` aceita `DRAFT`, por isso o botão "Registrar pagamento" aparece no rascunho.

## 2. Objetivo

Fazer o detalhe do contrato em `DRAFT` mostrar os dados calculados: valor emprestado, taxa ao mês (%), juros a receber, total a receber, nº e valor da parcela e cronograma previsto, **calculados no navegador** a partir dos termos já devolvidos pela API, reaproveitando a função da simulação (`simulate` / `simulateOpenEnded` em `apps/web/lib/simulation.ts`, que usa `generateSchedule` de `@pilla/finance`). A prévia é uma previsão, igual à da tela de Simulação: **nenhuma parcela é gravada** na criação do contrato. Sem mudança de API.

## 3. Escopo e fora de escopo

### Incluído
- Prévia calculada no navegador no detalhe do `DRAFT`: juros, total, taxa %, parcela e cronograma (mesmas colunas da simulação), com indicação visual de "Previsão".
- Reuso de `simulate`/`simulateOpenEnded` (e, se existir cálculo equivalente exposto pelo backend, preferir essa função); sem reimplementar regra de cálculo.
- Tratamento por tipo: parcelado com taxa (`INSTALLMENT`), pelo valor da parcela (taxa calculada), pagamento único (`SINGLE_PAYMENT`) e sem prazo (`INTEREST_ONLY`, exibido com `∞`).
- Data de desembolso da prévia: hoje em Brasília, recalculada na tela ao alterar a data em `LoanDraftActions`.
- Em `DRAFT`: Pago = R$ 0,00 e Saldo devedor = total previsto (principal + juros).
- Taxa ao mês visível também nos contratos ativos e demais status.
- Ocultar "Registrar pagamento" em `DRAFT` (RF-121).
- Testes automáticos só da lógica pura (adaptador contrato → pedido de simulação e comparação com `generateSchedule`), sem teste de tela (ADR-0017).

### Fora de escopo
- Mudar a API para a prévia (nenhum campo novo em `loanDetailResponse` ou `LoanDraftResponse`).
- Gravar parcelas na criação; mudar o fluxo de ativação.
- Alterar regras de cálculo do `@pilla/finance`.
- Tela de simulação (PRD-004), portal do cliente, renovação/renegociação além de não regredir.

## 4. Requisitos funcionais

### Prévia no DRAFT
- **RF-100** No detalhe de um contrato `DRAFT`, o navegador calcula e exibe juros, total, taxa ao mês (%), nº e valor da parcela e cronograma previsto (Nº, Vencimento, Principal, Juros, Parcela), a partir dos termos devolvidos por `GET /loans/{id}`.
- **RF-101** O cálculo reutiliza a função da simulação (`simulate`; `simulateOpenEnded` no contrato sem prazo), que usa o mesmo `generateSchedule` da ativação, com o `roundingStepCents` gravado no contrato.
- **RF-102** A prévia não grava parcelas nem chama a API para calcular.
- **RF-103** A prévia é identificada na tela como "Previsão" (badge ou texto).
- **RF-104** `INSTALLMENT` com taxa: juros > 0, total = principal + juros, taxa % e N linhas de cronograma.
- **RF-105** `SINGLE_PAYMENT`: juros, total, taxa % e 1 parcela no primeiro vencimento.
- **RF-106** Contrato pela parcela (`installmentAmountCents`): mostra a taxa calculada, juros, total e cronograma.
- **RF-107** Contrato sem prazo (`INTEREST_ONLY`): mostra parcela fixa, taxa %, juros do primeiro período e o símbolo **∞** no lugar do nº de parcelas/períodos; não exibe número fixo nem N de períodos.
- **RF-108** `ACTIVE`, `PAID_OFF`, `RENEWED`, `RENEGOTIATED`, `CANCELLED` e `WRITTEN_OFF` continuam usando as parcelas gravadas, sem regressão.
- **RF-109** Em `DRAFT`: "Pago" = R$ 0,00 e "Saldo devedor" = total previsto (principal + juros). No contrato sem prazo, o saldo mostra o principal e o texto indica que os juros são mensais (decidido).
- **RF-110** A taxa ao mês (a partir de `monthlyInterestRateBps`) aparece no detalhe de todos os status.

### Data de desembolso
- **RF-111** A prévia usa, por padrão, hoje em Brasília (como a simulação).
- **RF-112** Ao alterar a "Data do desembolso" em `LoanDraftActions`, a prévia é recalculada na tela, sem recarregar a página.
- **RF-113** Ativar com a mesma data da prévia gera parcelas idênticas às previstas (mesmos valores e datas).

### Interface
- **RF-117** `LoanDetailView` exibe, em `DRAFT`, os cards (Valor emprestado, Taxa ao mês, Juros, Total, Pago, Saldo devedor) e a tabela de cronograma previsto no lugar de "Sem parcelas.".
- **RF-121** O botão "Registrar pagamento" não aparece em contrato `DRAFT`. Hoje `acceptsPayment` (`apps/web/components/payments/payment-actions.ts:53`) aceita `DRAFT`; o requisito é que o botão do detalhe não apareça. Antes de mudar `acceptsPayment`, verificar seus outros usos (ex.: `allocation-preview-view.tsx` trata pagamento em `DRAFT`) para não quebrar o fluxo de pagamento pendente em rascunho.

## 5. Regras de negócio

- **RN-DC01** A prévia é somente leitura e calculada no cliente; não altera estado nem grava parcelas.
- **RN-DC02** Usa as condições congeladas no contrato (ADR-0008), vindas de `GET /loans/{id}`; não recalcula regra de arredondamento por conta própria (RN-C03 vem de `generateSchedule` com o `roundingStepCents` do contrato).
- **RN-DC03** A taxa exibida em contrato pela parcela é a calculada pelo motor (`rateFromInstallment`, como na simulação).
- **RN-DC04** `SINGLE_PAYMENT` tem uma única parcela, calculada por `generateSchedule`.
- **RN-DC05** Dinheiro em centavos inteiros; nunca `float`.
- **RN-DC06** Contrato sem prazo exibe `∞`; não projeta cronograma indefinido.
- **RN-DC07** Em `DRAFT`, Pago = R$ 0,00 e Saldo devedor = principal + juros previstos; após ativar, valem as parcelas gravadas.
- **RN-DC08** Data de desembolso padrão da prévia: hoje em Brasília; a data digitada na ativação prevalece.
- **RN-DC09** Ativar com a mesma data da prévia gera parcelas idênticas (teste automático da lógica pura).

## 6. Critérios de aceite

| ID | Cenário | Esperado |
|----|---------|----------|
| **CA-DC-00** | Reproduzir o print: criar contrato (ex.: R$ 10.000,00) e abrir o detalhe em rascunho. | Juros e Total deixam de ser R$ 0,00, a taxa ao mês aparece e a tabela deixa de mostrar "Sem parcelas.". |
| **CA-DC-01** | `DRAFT` parcelado (R$ 1.000, taxa informada, N parcelas). | Juros > 0, total = principal + juros, taxa % e N linhas. |
| **CA-DC-02** | Prévia versus ativação com a mesma data. | Teste automático da lógica pura: cronograma previsto idêntico ao de `generateSchedule` com os mesmos termos. |
| **CA-DC-03** | `DRAFT SINGLE_PAYMENT`. | Juros, total, taxa % e 1 linha no primeiro vencimento. |
| **CA-DC-04** | `DRAFT` pela parcela. | Taxa calculada, juros, total e cronograma exibidos. |
| **CA-DC-05** | `DRAFT` sem prazo. | Parcela fixa, taxa % e juros do período aparecem; o nº de parcelas/períodos é `∞`; nenhum número fixo. |
| **CA-DC-06** | Contrato `ACTIVE`/`PAID_OFF` etc. | Testes existentes do detalhe passam sem alteração; usam parcelas gravadas. |
| **CA-DC-07** | `DRAFT`: Pago e Saldo devedor. | Pago = R$ 0,00; Saldo devedor = principal + juros previstos (ex.: R$ 10.000,00 a 10% a.m. em 10 parcelas, R$ 20.000,00 como na simulação). |
| **CA-DC-08** | Nenhuma parcela gravada nem chamada extra à API na prévia. | Abrir o detalhe de um `DRAFT` não cria linhas em `lending.installments`; nenhum endpoint novo. |
| **CA-DC-09** | Taxa nos demais status. | A taxa ao mês aparece em contratos ativos, quitados etc., em % com 2 casas. |
| **CA-DC-10** | Alterar a data de desembolso em `LoanDraftActions`. | Cronograma e vencimentos recalculam sem recarregar a página. |
| **CA-DC-11** | Detalhe de contrato `DRAFT`. | O botão "Registrar pagamento" não aparece; aparece em `ACTIVE`. |

Critérios de tela são verificação manual (ADR-0017, emenda 19/11); CA-DC-02 e CA-DC-08 têm teste automático só na lógica pura.

## 7. Riscos

| Risco | Prob. | Impacto | Mitigação |
|-------|-------|---------|-----------|
| Prévia diverge da ativação se o navegador montar o pedido de forma diferente da API. | Média | Alto | Reusar `simulate` e `generateSchedule`; teste de lógica pura comparando os dois caminhos (CA-DC-02). |
| Data da prévia diferente da data gravada na ativação. | Alta | Médio | RF-112 e RF-113: recalcular ao alterar a data. |
| Contrato sem prazo: saldo devedor em `DRAFT` ambíguo. | Média | Baixo | `∞` e texto explicativo; confirmar na RFC. |
| Esconder "Registrar pagamento" no rascunho quebrar o fluxo de pagamento pendente em `DRAFT` (`acceptsPayment` tem outros usos). | Média | Médio | RF-121: ocultar só o botão do detalhe ou verificar todos os usos antes de mudar `acceptsPayment`. |
| Regressão nos contratos ativos. | Baixa | Alto | RF-108: caminho atual preservado. |
| Fuso horário da data "hoje". | Baixa | Médio | Usar `todayInBrt` (já usado na página). |

## 8. Perguntas em aberto

| # | Pergunta | Status |
|---|----------|--------|
| 1 | Fonte da verdade da prévia. | **Decidido:** no navegador, não na API. Usar função de cálculo do backend se existir; senão reusar `simulate` da simulação (`@pilla/finance`). O `GET /loans/{id}` já devolve os termos necessários, então não há mudança de API. |
| 2 | Data de desembolso da prévia. | **Decidido:** hoje em Brasília por padrão; recalcular na tela ao alterar a data em `LoanDraftActions`. |
| 3 | Gerar parcelas já na criação? | **Decidido (confirmado pelo Joel):** a previsão é calculada e mostrada, **sem gravar parcelas** na criação, igual à Simulação. |
| 4 | Taxa ao mês também em contratos ativos? | **Decidido:** sim. |
| 5 | Campos esperados (RF-100 a RF-107). | **Decidido:** de acordo. |
| 6 | "Registrar pagamento" em rascunho. | **Decidido:** não deve aparecer. Virou RF-121 e CA-DC-11. |
| 7 | Pago e Saldo devedor em `DRAFT`. | **Decidido:** Pago = 0; Saldo devedor = total (emprestado + juros). RF-109, RN-DC07, CA-DC-07. |
| 8/9 | Contrato sem prazo: quantos períodos mostrar. | **Decidido:** símbolo `∞`, sem N de períodos. RF-107, CA-DC-05. |

Contrato sem prazo, saldo devedor em rascunho: **Decidido (confirmado pelo Joel):** principal + texto "juros mensais", sem total fixo.

## 9. Pendências

- **PEND-DC-01** (resolvida) Print recebido e descrito na seção 1.
- **PEND-DC-02** (resolvida) Pago = 0 e Saldo devedor = total em `DRAFT`.
- **PEND-DC-03** (resolvida) Contrato sem prazo mostra `∞`, sem N de períodos.
- **PEND-DC-04** (resolvida) Joel confirmou: previsão sem gravar parcelas na criação.
- **PEND-DC-05** (resolvida) Joel confirmou: saldo do rascunho sem prazo = principal + texto de juros mensais.

## 10. Métricas de sucesso

- O detalhe do `DRAFT` mostra juros, total, taxa e cronograma, calculados no navegador, sem gravar parcelas nem mudar a API.
- Prévia idêntica ao cronograma gerado na ativação com a mesma data (teste da lógica pura).
- Zero regressão em contratos não rascunho.
- "Registrar pagamento" não aparece em rascunho.

## 11. Próximo passo

Detalhes técnicos em [RFC-008](../rfc/RFC-008-previa-do-contrato-em-rascunho.md). Este rascunho não autoriza implementação.
