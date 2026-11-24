# Plano E13-F03A: web, formulário de parâmetros padrão

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-40, RF-41, RN-C12 e CA-10, ADR-0004, ADR-0008, ADR-0013, `docs/plano/decisoes-2026-11-19.md`, `docs/plano/E13.md` D5, D6, D8 e D10, `docs/plano/E13-F01/plano.md` (contrato do `PUT`), `docs/plano/E10-F08/plano.md`. Tela sem teste de componente (emenda da ADR-0017); a lógica de conversão e a Server Action têm teste unitário (lógica isolada, `capability/testing.md`); a tela é coberta pelo E2E da F04A e pela revisão visual.

## Dependência
Depende só da F01 (`PUT`), do cliente base da E10-T15 e do shell da E9-T13. Roda em paralelo à E11 e ao painel.

## Escopo

Entra:
- `apps/web/lib/api/settings.ts`: `getDefaultTerms` (GET) e `updateDefaultTerms` (PUT com o corpo inteiro), sobre o wrapper da E9-T15, resposta parseada com `defaultTermsResponse`.
- `apps/web/components/settings/default-terms-values.ts`: lógica pura. `toFormValues` (bps e centavos para texto com vírgula, via `formatReais`) e `toUpdateRequest` (texto para inteiros, via `parseReais`; só aceita `0,00` nos campos decimais e inteiros na carência; os limites ficam com a API). `FIELD_OF_API` liga o nome do campo da API ao do formulário.
- `/configuracoes` (`page.tsx`, `loading.tsx`): formulário com os cinco campos do RF-40, pré-preenchido pelo `GET`: "Multa por atraso (%)", "Juros de mora (% ao mês)", "Carência (dias)", "Taxa de juros sugerida (% ao mês)", "Passo de arredondamento (R$)" (padrão R$ 5,00).
- `actions.ts`: Server Action que revalida o corpo com `updateDefaultTermsRequest` e chama o `PUT`; sucesso mostra "Parâmetros atualizados." (aviso e status); erro da API aparece ao lado do campo (via `fieldErrors`) ou como mensagem geral.
- Aviso fixo sob o formulário: a mudança vale só para contratos criados daqui em diante; os existentes mantêm os seus (ADR-0008).
- Item "Configurações" no menu lateral (`admin-nav.tsx`).

Fora: histórico de vigências; ajuste por contrato (já na E10-F08, RF-41); alterar o passo/limites além do que a API valida.

Cartões: `docs/plano/E13.yaml` (E13-T05, tela: `skills` shadcn, tailwind-css, react-best-practices e accessibility).

## Contrato
- `apps/web/lib/api/settings.ts`: `getDefaultTerms(): Promise<DefaultTermsResponse>`; `updateDefaultTerms(body: UpdateDefaultTermsRequest): Promise<DefaultTermsResponse>`.
- `default-terms-values.ts`: `toFormValues(terms: DefaultTermsResponse): DefaultTermsFormValues`; `toUpdateRequest(values): {ok: true, data: UpdateDefaultTermsRequest} | {ok: false, fieldErrors}`.
- `actions.ts`: `updateDefaultTermsAction(input: unknown): Promise<{ok: true, terms} | {ok: false, message, fieldErrors}>`.

## Arquivos de produção

| Arquivo | Domínio | Teste | Motivo |
|---|---|---|---|
| `apps/web/components/settings/default-terms-values.ts` | sim | tdd | - |
| `apps/web/lib/api/settings.ts` | não | tdd | - |
| `apps/web/app/(admin)/configuracoes/actions.ts` | não | tdd | - |
| `apps/web/components/settings/default-terms-form.tsx` | não | tdd | validação e estados do formulário, cobertos pelo E2E |
| `apps/web/app/(admin)/configuracoes/page.tsx` | não | dispensa-estilo | só monta o cabeçalho e o formulário a partir do `GET`; sem condição nem cálculo |
| `apps/web/app/(admin)/configuracoes/loading.tsx` | não | dispensa-estilo | esqueleto de carregamento, só layout |

`admin-nav.tsx` e `lib/labels.ts` são compartilhados e ficam fora de `sources`.

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| Multa por atraso (%) | `^\d+,\d{2}$` (ex.: "2,00") | "0,00" | "100,00" (limite da API) | "", "2", "2.5", "2,5", "-1,00", "1e1", "100,01" | sem vírgula e 2 casas: "Use o formato 0,00" no campo; acima do teto: erro da API no campo | RF-40; E13-F01 |
| Juros de mora (% ao mês) | idem | "0,00" | "100,00" | idem | idem | RF-40 |
| Taxa de juros sugerida (% ao mês) | idem | "0,00" | "100,00" | idem | idem | RF-40 |
| Carência (dias) | `^\d+$` | "0" | "365" | "", "1,5", "-1", "3 dias", "366" | "Use somente números inteiros"; acima do teto: erro da API | RF-40; E13-F01 |
| Passo de arredondamento (R$) | `^\d+,\d{2}$` | "0,01" | "1000,00" (limite da API) | "", "0,00", "5", "5.00", "1000,01" | formato: "Use o formato 0,00"; 0 ou acima do teto: erro da API | RN-C12; E13-F01 |

Espaços em volta são aparados. A conversão usa inteiros (`parseReais`, BigInt); nunca `parseFloat` nem multiplicação por 100 em ponto flutuante (ADR-0004).

## Riscos
- Defeito suspeito (conferir antes de testar): `toFormValues` usa `formatReais`, que põe separador de milhar. O passo no teto (100000 centavos) vira "1.000,00", que não passa em `^\d+,\d{2}$`; reabrir `/configuracoes` com o passo máximo e salvar sem editar daria "Use o formato 0,00". Cenário C9 cobre; corrigido aceitando o ponto de milhar na validação (decisão técnica, não de produto).
- Formato rígido ("2" não é aceito, só "2,00"): é o comportamento atual; relaxar é decisão de UX, fora desta feature.
- Salvar valores iguais aos vigentes responde 200 sem nova vigência (F01 A9); a tela mostra o mesmo "Parâmetros atualizados.".

## Dependências
F01 (`PUT`), E10-T15 (cliente), E9-T13 (shell, `FormField`, `PageHeader`), E9-T15 (`apiFetch`). Destrava F04A.

## Critérios de aceite

### A1: conversão de bps e centavos para o formulário
- entrada: termos `{lateFeeBps: 200, lateInterestMonthlyBps: 100, gracePeriodDays: 3, suggestedMonthlyRateBps: 633, roundingStepCents: 500}`
- domínio: `defaultTermsResponse`
- saída: `{lateFee: "2,00", lateInterest: "1,00", gracePeriodDays: "3", suggestedRate: "6,33", roundingStep: "5,00"}`
- erro: nenhum
- fonte: RF-40; ADR-0004
- camada: unit, mut

### A2: conversão do formulário para o corpo da API
- entrada: os valores de A1 como texto; textos com espaços em volta
- domínio: tabela de entradas
- saída: `{ok: true, data}` com inteiros iguais aos de A1 (ida e volta idêntica); sem ponto flutuante
- erro: nenhum
- fonte: RF-40; ADR-0004
- camada: unit, mut

### A3: formato inválido aponta o campo
- entrada: um campo por vez fora do formato (`"2"` na multa, `"1,5"` na carência, `""`, `"5.00"`)
- domínio: tabela de entradas
- saída: `{ok: false, fieldErrors}` só com os campos inválidos: "Use o formato 0,00" nos decimais e "Use somente números inteiros" na carência; nenhuma chamada à API
- erro: mensagem ao lado do campo
- fonte: ADR-0013
- camada: unit, mut

### A4: a Server Action revalida e repassa
- entrada: corpo válido; corpo inválido (campo ausente, negativo); erro 400 da API com campos; erro interno da API
- domínio: `updateDefaultTermsRequest`
- saída: válido chama `PUT` e devolve `{ok: true, terms}`; inválido devolve `{ok: false, message: "Confira os campos."}` sem chamar a API; erro da API devolve `fieldErrors` e `message`; erro interno vira mensagem genérica
- erro: conforme a entrada
- fonte: RFC-004 §6; E13-F01 A8
- camada: unit

### A5: cliente HTTP
- entrada: `getDefaultTerms()` e `updateDefaultTerms(body)`
- domínio: corpo com os cinco campos
- saída: `GET /settings/default-terms` e `PUT /settings/default-terms` com o corpo inteiro; respostas parseadas com `defaultTermsResponse`
- erro: resposta fora do schema falha o parse
- fonte: E9-T15; RFC-004 §3
- camada: unit

### A6: a rota abre com os valores vigentes
- entrada: ADMIN abre `/configuracoes`
- domínio: termos vigentes da API
- saída: os cinco campos preenchidos no formato da tabela; aviso fixo "A mudança vale só para contratos criados daqui em diante; os contratos existentes mantêm os seus parâmetros."
- erro: falha do `GET` mostra a tela de erro; carregando mostra `loading.tsx`
- fonte: RF-40; ADR-0008
- camada: e2e

### A7: salvar grava a nova vigência
- entrada: altera a multa para outro valor e clica "Salvar"
- domínio: tabela de entradas
- saída: "Parâmetros atualizados." (aviso e status); recarregar mostra o novo valor; o botão mostra "Salvando…" e fica desabilitado durante o envio
- erro: erro da API ao lado do campo ou mensagem geral (`role="alert"`)
- fonte: RF-40; E13-F01 A1 e A3
- camada: e2e

### A8: contrato antigo mantém, novo traz o padrão
- entrada: contrato criado antes da mudança e outro depois, abrindo o formulário de contrato
- domínio: multa padrão alterada
- saída: o formulário de novo contrato vem pré-preenchido com o novo padrão; o contrato antigo mantém a multa original
- erro: nenhum
- fonte: RF-41; RN-C12; CA-10
- camada: e2e

### A9: menu lateral
- entrada: ADMIN em qualquer tela do admin
- domínio: -
- saída: item "Configurações" no menu, que leva a `/configuracoes` e marca a rota ativa
- erro: nenhum
- fonte: ADR-0013
- camada: e2e

### A10: teto do passo reabre sem erro
- entrada: termos com `roundingStepCents: 100000` carregados no formulário e salvos sem edição
- domínio: passo no teto da API
- saída: o campo mostra um texto que a própria validação aceita (a validação aceita o ponto de milhar de `formatReais`) e o `PUT` leva 100000
- erro: nenhum
- fonte: E13-F01 (teto R$ 1.000); ADR-0004
- camada: unit

## Cenários
- C1 (A1, unit): `toFormValues` escreve bps e centavos com vírgula (633 vira "6,33").
- C2 (A2, unit): ida e volta devolve o corpo original em inteiros.
- C3 (A3, unit): "2" na multa e "1,5" na carência apontam os dois campos com as mensagens da tabela.
- C4 (A2, unit): espaços em volta são aparados.
- C5 (A4, unit): a Server Action grava a nova vigência e revalida a rota.
- C6 (A4, unit): entrada inválida não chama a API.
- C7 (A4, unit): erro da API devolve campos e mensagem; erro interno vira mensagem genérica.
- C8 (A5, unit): `getDefaultTerms` lê `GET /settings/default-terms`; `updateDefaultTerms` manda `PUT` com o corpo inteiro.
- C9 (A10, unit): `toFormValues` com 100000 centavos e a volta por `toUpdateRequest` dão `{ok: true}` com 100000.
- C10 (A6, e2e): abre com os valores do seed no formato `0,00` e o aviso fixo.
- C11 (A7, e2e): altera a multa, salva, recarrega e vê o novo valor; restaura no fim.
- C12 (A8, e2e): CA-10 pela tela de contrato.
- C13 (A9, e2e): menu "Configurações" marca a rota ativa.

## Arquivos de teste previstos
- `apps/web/components/settings/default-terms-values.test.ts` (pacote `@pilla/web`; camadas unit e mut; C1 a C4, C9)
- `apps/web/app/(admin)/configuracoes/actions.test.ts` (camada unit; C5 a C7)
- `apps/web/lib/api/settings.test.ts` (camada unit; C8)
- `apps/web/e2e/settings-alerts.e2e.ts` (camada e2e, arquivo da F04A; C10 a C13)

## Pendências
- nenhuma de produto. O defeito do passo no teto (A10) foi confirmado pelo C9 e corrigido (regex aceita milhar com ponto); nota em `docs/pendencias/DEF-007.md`.
