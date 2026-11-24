# Plano E13-F02A: painel de alertas, blocos de parcelas (contrato completo)

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-50, RN-E01 a RN-E03, ADR-0004, ADR-0005, ADR-0007, RFC-002 §3.5, RFC-004 §3, `docs/plano/E10-F05/plano.md`, `docs/plano/E10.md` D5 e D11, `docs/plano/E13.md` D1 a D4 e D7, `docs/pendencias/README.md` (Q1 = DEC-E13-01, Q2 = DEC-E13-02, Q3 = DEC-E13-03).

## Escopo

Entra:
- `GET /api/v1/dashboard/today` (RFC-004 §3): sem parâmetros; a data de referência é hoje em Brasília (E10 D11).
- Quatro blocos no contrato `dashboardTodayResponse`; a F02A calcula três (`dueToday`, `dueThisWeek`, `overdue`) e define o quarto (`pendingReview`), que a F02B preenche (D2). Sem pendentes o bloco é `{count: 0, totalCents: 0, items: []}`.
- Fonte: contratos ACTIVE, suas parcelas e as alocações confirmadas, pelo mesmo `assessLoan` e `@pilla/finance` da E10-F05. Nada é gravado (ADR-0005); sem rotina diária (D4).
- Só entram parcelas com valor em aberto maior que zero (principal + juros ainda não alocados) de contratos ACTIVE. Contratos DRAFT, CANCELLED, PAID_OFF e WRITTEN_OFF ficam fora.
- Regra da E10-F05: OVERDUE logo após o vencimento; carência só isenta encargos de mora (padrão 0, PEND-04); mora só sobre o saldo em aberto. Pagamento `PENDING_REVIEW` não desconta o aberto (só alocação confirmada).

Fora: pendentes de conferência (F02B); paginação (D7); escrita; `loan_positions`.

Cartões: `docs/plano/E13.yaml` (E13-T08 testes de schema, E13-T03 testes HTTP, E13-T04 implementação).

## Contrato

Arquivo `packages/schemas/src/api/lending/dashboard-today.ts`. Dinheiro em centavos inteiros (ADR-0004); todos `strictObject`.

```ts
dueInstallmentItem = {
  loanId, loanNumber, personId, personName: string(min 1),
  installmentNumber: int > 0, dueDate: isoDate,
  openCents: cents,                // principal + juros ainda não alocados
  status: "OPEN" | "PARTIAL",
}
overdueInstallmentItem = {
  loanId, loanNumber, personId, personName, installmentNumber, dueDate, openCents,
  daysOverdue: int >= 1,           // hoje - vencimento, em dias
  lateChargesCents: cents,         // multa + mora na data, sobre o saldo em aberto
  totalDueCents: cents,            // openCents + lateChargesCents
  status: "OVERDUE" | "OVERDUE_PARTIAL",
}
pendingReviewItem = {              // preenchido na F02B
  paymentId, loanId, loanNumber, personName, loanStatus: loanStatusSchema,
  amountCents: positiveCents, paidAt: isoDate,
  method: "PIX" | "BOLETO" | "CASH" | "BANK_TRANSFER", createdAt: instant,
}
block<T> = { count: int >= 0, totalCents: cents, items: T[] }
dashboardTodayResponse = {
  referenceDate: isoDate,          // hoje em Brasília
  weekEndDate: isoDate,            // referenceDate + 7 dias
  dueToday, dueThisWeek, overdue, pendingReview   // block<...>
}
```

Totais: `dueToday` e `dueThisWeek` somam `openCents`; `overdue` soma `totalDueCents`; `pendingReview` soma `amountCents`. `count` = `items.length`.

Rota: `GET /api/v1/dashboard/today` → 200 `DashboardTodayResponse`. Só ADMIN (ADR-0007, D9). Erro inesperado: 500 `INTERNAL_ERROR` (RFC-004 §6).

## Regras

| Bloco | Regra | Fonte |
|---|---|---|
| `dueToday` | vencimento = hoje, aberto > 0 | RF-50 |
| `dueThisWeek` | hoje < vencimento <= hoje + 7 dias; o que vence hoje não se repete | RF-50; pendência E13-F02A (resolvida a, 21/11) |
| `overdue` | vencimento < hoje e aberto > 0 | RF-50, RN-E01 |
| encargos | `lateChargesAt` na data de hoje, sobre o saldo em aberto, com a carência do próprio contrato | RN-E01, RN-E02, RFC-002 §3.5 |
| ordem | `dueToday` por número do contrato, depois parcela; `dueThisWeek` por vencimento, empate contrato; `overdue` por `daysOverdue` desc, empate contrato e parcela | decisão desta feature (Q2 em `E13-pendencias-pm.md`, padrão aplicado) |

## Arquivos de produção

| Arquivo | Domínio | Teste | Motivo |
|---|---|---|---|
| `packages/schemas/src/api/lending/dashboard-today.ts` | sim | tdd | - |
| `apps/api/src/lending/application/dashboard-today.ts` | sim | tdd | - |
| `apps/api/src/lending/application/dashboard-service.ts` | não | tdd | - |
| `apps/api/src/lending/http/dashboard.controller.ts` | não | tdd | - |

`infra/loan-queries.ts`, `loans-service.ts`, `loan-assessment.ts` e `lending.module.ts` são compartilhados com outras features e ficam fora de `sources`; os testes HTTP os exercitam.

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| corpo, cabeçalhos, path | sem entrada | - | - | - | - | RFC-004 §3 |
| query string | qualquer parâmetro é ignorado | - | - | `?date=2020-01-01` não muda a data de referência | nenhum (200) | decisão desta feature; consultas da E10 |
| relógio | `now` do servidor convertido a Brasília (UTC-3 fixo) | - | - | 02:00Z do dia 21 ainda é dia 20 | - | E10 D11 |

## Riscos
- Varredura de todos os contratos ACTIVE a cada chamada: aceito no MVP (D7); C1 a C27 rodam em PGlite com poucos contratos.
- Divergência de encargos entre painel e detalhe do contrato: o painel reusa `assessLoan` e `@pilla/finance`; C15 e C16 comparam com `@pilla/finance`.
- Virada de dia à meia-noite de Brasília: C25 e C26.

## Dependências
E10-T10 (consulta e `assessLoan`), E10 D11 (hoje em Brasília), `payments/public` (alocações confirmadas), `people/public` (nomes), E14 (guarda ADMIN). Destrava F02B e F03B.

## Critérios de aceite

### A1: parcela que vence hoje
- entrada: contrato ACTIVE com parcela em aberto de vencimento = hoje
- domínio: relógio (hoje em Brasília)
- saída: item em `dueToday` com `loanId`, `loanNumber`, `personId`, `personName`, `installmentNumber`, `dueDate`, `openCents` e `status` OPEN; fora dos demais blocos
- erro: nenhum
- fonte: RF-50
- camada: unit, mut

### A2: janela da semana
- entrada: parcelas com vencimento em hoje + 1, hoje + 7 e hoje + 8
- domínio: relógio
- saída: hoje + 1 e hoje + 7 em `dueThisWeek`; hoje + 8 em nenhum bloco; o que vence hoje não se repete em `dueThisWeek`; `weekEndDate` = hoje + 7
- erro: nenhum
- fonte: RF-50; pendência E13-F02A (resolvida a)
- camada: unit, mut

### A3: parcela atrasada
- entrada: parcela em aberto com vencimento ontem
- domínio: relógio
- saída: item em `overdue` e em nenhum bloco de vencendo
- erro: nenhum
- fonte: RF-50; RN-E01
- camada: unit, mut

### A4: o que não aparece
- entrada: parcela PAID; contratos DRAFT, CANCELLED, PAID_OFF e WRITTEN_OFF com parcelas vencidas; contrato ACTIVE sem parcelas
- domínio: status do contrato e da parcela
- saída: nenhum desses itens em nenhum bloco; as parcelas de um contrato ACTIVE aparecem ao lado das ignoradas
- erro: nenhum
- fonte: RF-50; ADR-0005
- camada: unit, mut

### A5: valor em aberto
- entrada: parcela com alocações confirmadas parciais; pagamento `PENDING_REVIEW` do mesmo contrato
- domínio: alocações confirmadas
- saída: `openCents` = principal + juros menos o alocado; parcela parcialmente paga sai PARTIAL (a vencer) ou OVERDUE_PARTIAL (atrasada); pagamento pendente não reduz o aberto
- erro: nenhum
- fonte: RN-E01; RFC-002 §3.5; RF-50
- camada: unit, mut

### A6: contagem e totais
- entrada: vários itens em cada bloco
- domínio: blocos de parcelas
- saída: `count` = `items.length`; `totalCents` de `dueToday` e `dueThisWeek` = soma de `openCents`; o de `overdue` = soma de `totalDueCents`
- erro: nenhum
- fonte: contrato da F02A (D2)
- camada: unit, mut

### A7: dias de atraso
- entrada: parcela vencida em 30/10 com hoje = 02/11 (virada de mês); ontem
- domínio: relógio, `dueDate`
- saída: `daysOverdue` = hoje menos vencimento, em dias (3 e 1), sempre >= 1
- erro: nenhum
- fonte: RF-50; `daysBetween` de `@pilla/finance`
- camada: unit, mut

### A8: encargos sobre o saldo em aberto
- entrada: parcela atrasada 1 dia com carência 0; parcela parcialmente paga e atrasada
- domínio: carência do contrato, aberto
- saída: `lateChargesCents` igual a `lateChargesAt` de `@pilla/finance` na data, sobre o saldo em aberto (não sobre a parcela inteira); com carência 0, 1 dia de atraso já tem encargos
- erro: nenhum
- fonte: RN-E01; RN-E02; RFC-002 §3.5
- camada: unit, mut

### A9: carência
- entrada: parcela atrasada de contrato com carência 3, em 1, 3 e 4 dias de atraso; dois contratos com carências diferentes
- domínio: `gracePeriodDays` do contrato (cópia, ADR-0008)
- saída: está em `overdue` desde o dia 1 com `lateChargesCents` 0 até o dia 3 e com encargos a partir do dia 4; `totalDueCents` = `openCents` + `lateChargesCents`; cada contrato usa a sua carência
- erro: nenhum
- fonte: RN-E01; ADR-0008; E13 D3
- camada: unit, mut

### A10: forma da resposta (schema)
- entrada: resposta com datas e quatro blocos `{count, totalCents, items}`; resposta sem um bloco, sem data, bloco sem `count`/`totalCents`/`items`
- domínio: contrato
- saída: a completa passa; as demais falham
- erro: `safeParse` falha
- fonte: D2; RFC-004 §3
- camada: unit

### A11: itens por bloco (schema)
- entrada: item atrasado sem `daysOverdue`, com `daysOverdue` 0, com status de vencendo; item de vencendo com `daysOverdue` ou status OVERDUE; item pendente sem campo ou com `amountCents` 0
- domínio: contrato
- saída: `overdue` exige `daysOverdue >= 1`, `lateChargesCents`, `totalDueCents` e status OVERDUE ou OVERDUE_PARTIAL; vencendo aceita só OPEN ou PARTIAL e não tem `daysOverdue`; pendente exige todos os campos e `amountCents > 0`
- erro: `safeParse` falha na entrada fora do contrato
- fonte: D2
- camada: unit

### A12: estrito e inteiros (schema)
- entrada: chave desconhecida na raiz, num bloco e num item; decimal em qualquer campo de centavos; contagem ou total negativo; quatro blocos vazios
- domínio: contrato
- saída: chaves desconhecidas, decimais e negativos rejeitados; quatro blocos vazios (inclusive `pendingReview` `{0, 0, []}`) são válidos
- erro: `safeParse` falha
- fonte: ADR-0004; `strictObject`
- camada: unit

### A13: ordem
- entrada: vários contratos e parcelas em cada bloco
- domínio: itens
- saída: ordem da tabela de regras
- erro: nenhum
- fonte: decisão desta feature (Q2)
- camada: unit, mut

### A14: bloco de pendentes presente
- entrada: sem pagamentos `PENDING_REVIEW`
- domínio: -
- saída: `pendingReview` = `{count: 0, totalCents: 0, items: []}`. O preenchimento real é da F02B (A1 a A8 de lá); o teste da F02A que afirmava o fixo com pendentes no banco foi substituído (F02B A8)
- erro: nenhum
- fonte: D2
- camada: unit

### A15: nada é gravado e banco vazio
- entrada: chamada com dados; chamada com banco sem contratos
- domínio: -
- saída: nenhuma linha criada ou alterada em nenhuma tabela; banco vazio responde 200 com as datas e quatro blocos vazios
- erro: nenhum
- fonte: ADR-0005; D3
- camada: unit

### A16: data de referência em Brasília
- entrada: relógio em 02:00Z do dia 21 e logo após a meia-noite de Brasília
- domínio: relógio
- saída: `referenceDate` é o dia 20 no primeiro caso (não o 21 de UTC) e avança um dia no segundo; os blocos usam essa data
- erro: nenhum
- fonte: E10 D11; ADR-0005
- camada: unit

### A17: parâmetro desconhecido na query
- entrada: `?foo=bar`
- domínio: query string
- saída: 200 igual ao da chamada sem query
- erro: nenhum
- fonte: consultas da E10
- camada: unit

## Cenários
- C1 (A1, A15, unit): banco vazio responde 200 com as duas datas e quatro blocos vazios.
- C2 (A1, unit): parcela de hoje em `dueToday` com pessoa e contrato.
- C3 (A2, unit): hoje + 1 e hoje + 7 em `dueThisWeek`; hoje + 8 em nenhum bloco.
- C4 (A2, unit): o que vence hoje não se repete em `dueThisWeek`.
- C5 (A3, unit): parcela de ontem em `overdue` e fora dos blocos de vencendo.
- C6 (A4, unit): parcela totalmente paga em nenhum bloco.
- C7 (A4, unit): contratos DRAFT, CANCELLED, PAID_OFF e WRITTEN_OFF em nenhum bloco.
- C8 (A4, unit): parcelas de contrato ACTIVE listadas ao lado das ignoradas.
- C9 (A5, A4, unit): `openCents` desconta alocações; parcial a vencer é PARTIAL; contrato ACTIVE sem parcelas não soma nada.
- C10 (A5, unit): parcial atrasada é OVERDUE_PARTIAL com o saldo em aberto.
- C11 (A5, unit): pagamento aguardando conferência não reduz o aberto.
- C12 (A6, unit): `count` e `totalCents` de `dueToday` e `dueThisWeek` batem com os itens.
- C13 (A6, unit): total de `overdue` = soma de `totalDueCents`.
- C14 (A7, unit): `daysOverdue` atravessa a virada de mês.
- C15 (A8, unit): carência 0, 1 dia de atraso, encargos iguais a `@pilla/finance`.
- C16 (A8, unit): encargos sobre o saldo em aberto.
- C17 (A9, unit): carência 3, sem encargos do dia 1 ao 3.
- C18 (A9, unit): carência 3, encargos a partir do dia 4.
- C19 (A9, unit): cada contrato usa a sua carência.
- C20 (A13, unit): `dueToday` por contrato e parcela.
- C21 (A13, unit): `dueThisWeek` por vencimento, empate por contrato.
- C22 (A13, unit): `overdue` por `daysOverdue` desc, empate por contrato e parcela.
- C23 (A14, unit): sem pendentes, `pendingReview` vazio.
- C24 (A15, unit): a chamada não grava linha em nenhuma tabela.
- C25 (A16, unit): 02:00Z do dia 21 ainda é dia 20 em Brasília.
- C26 (A16, unit): logo após a meia-noite de Brasília a data de referência avança.
- C27 (A17, unit): parâmetro desconhecido na query é ignorado.
- C28 (A10, unit): schema aceita datas e quatro blocos `{count, totalCents, items}`.
- C29 (A10, unit): schema rejeita resposta sem bloco ou sem data.
- C30 (A10, unit): schema rejeita bloco sem `count`, `totalCents` ou `items`.
- C31 (A12, unit): schema rejeita contagem, total e centavos negativos ou fracionários.
- C32 (A11, unit): schema exige `daysOverdue >= 1`, `lateChargesCents` e `totalDueCents` no atrasado.
- C33 (A11, unit): schema aceita OVERDUE_PARTIAL e rejeita os status de vencendo no atrasado.
- C34 (A11, unit): item de vencendo não tem `daysOverdue` e só aceita OPEN ou PARTIAL.
- C35 (A11, unit): item pendente exige todos os campos e `amountCents > 0`.
- C36 (A12, unit): schema rejeita chave desconhecida na raiz, no bloco e no item.
- C37 (A12, unit): schema aceita `pendingReview` vazio e quatro blocos vazios.

## Arquivos de teste previstos
- `packages/schemas/src/api/lending/dashboard-today.test.ts` (pacote `@pilla/schemas`; camada unit; C28 a C37)
- `apps/api/src/lending/http/dashboard-today.http.test.ts` (pacote `@pilla/api`; PGlite; camadas unit e mut; C1 a C27)

A numeração C17 a C26 antiga do schema virou C28 a C37 para não colidir com os cenários HTTP; os títulos dos testes existentes (`it`) continuam com os números antigos e devem ser realinhados quando o `scenarios` do estado for gravado (etapa 2).

## Pendências
- Ordem dos blocos (Q2): padrão aplicado, aguarda o ok do Joel; não bloqueia. Ver `docs/pendencias/README.md` (Q1 = DEC-E13-01, Q2 = DEC-E13-02, Q3 = DEC-E13-03).
