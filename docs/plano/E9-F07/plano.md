# Plano E9-F07: cliente da API no web (servidor, tipado)

Plano escrito no refinamento (rodada 1), **depois** da implementação (commit 0328b49), a partir do cartão E9-T15 em
`docs/plano/E9.yaml` e do código. Fontes: ADR-0013, RFC-004 §2 e §6, `docs/plano/E9.md` D4 e D9, decisão do Joel de
20/11/2026 (`version` no corpo do PATCH, ver `docs/plano/E9-F03/plano.md`).

## Escopo

Entra (E9-T15):
- `apps/web/lib/api/client.ts`: `apiFetch` só no servidor (lança erro se `window` existe), base `PILLA_API_URL`,
  resposta validada com o Zod de `@pilla/schemas`, problem+json vira `ApiProblem` tipado (`status`, `code`, `detail`,
  erros por campo).
- `apps/web/lib/api/people.ts`: funções de pessoa, endereço e PIX (lista, ficha, criar, editar, endereços e chaves).
- `lib/mock-data.ts` deixa de ser usado pelo código de pessoas.

Fora: telas (F08 a F10), login e redirecionamento por 401 (E14-F06 acrescentou o desvio para `/login`), cache do Next
(as telas são dinâmicas, D4).

## Arquivos de produção

Fora do fluxo de feature (ADR-0017, emenda de 19/11): sem teste novo nesta feature; `sources`, `tests` e `criteria` do
estado ficam vazios. Os critérios abaixo são a lista de conferência (leitura de código e uso pelas telas).

| Arquivo | Domínio |
|---|---|
| `apps/web/lib/api/client.ts` | não |
| `apps/web/lib/api/people.ts` | não |

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada.

### A1: chamada só no servidor, com a base da API
- entrada: `apiFetch({ path: "/people", schema })` em Server Component ou Server Action; e a mesma chamada num módulo de cliente.
- domínio: ambiente servidor e navegador; `PILLA_API_URL` definido.
- saída: no servidor, `GET ${PILLA_API_URL}/people`; no navegador, o próprio import do módulo lança "lib/api/client só pode ser usado no servidor".
- erro: `PILLA_API_URL` ausente lança "PILLA_API_URL não definida" na chamada (a tela cai no estado de erro).
- fonte: D4; ADR-0013.
- camada: visual (leitura de código)

### A2: resposta 2xx validada pelo contrato
- entrada: `GET /people/{id}` com 200 e corpo conforme `personDetailResponse`; e um 200 com corpo fora do contrato.
- domínio: corpo válido e inválido.
- saída: corpo válido devolve o objeto tipado; corpo inválido lança `ApiProblem(status, null)` (sem `code`).
- erro: contrato quebrado não chega à tela como dado parcial.
- fonte: RFC-004 §2; done do E9-T15.
- camada: visual (leitura de código)

### A3: problem+json vira ApiProblem tipado
- entrada: respostas 400 `VALIDATION_FAILED` com erros por campo, 404 `NOT_FOUND`, 409 `DUPLICATE_CPF`, 409 `VERSION_CONFLICT`, 500.
- domínio: todos os códigos do catálogo (RFC-004 §6) e corpo não JSON.
- saída: `ApiProblem` com `status`, `code`, `detail` e erros por campo; as telas usam `code` (nunca o texto) para decidir.
- erro: corpo sem problem+json vira `ApiProblem` com `code` nulo.
- fonte: RFC-004 §6; D8.
- camada: visual (leitura de código)

### A4: edição manda `version` no corpo
- entrada: `updatePerson(id, { ..., version: 3 })`.
- domínio: PATCH de pessoa.
- saída: `PATCH /people/{id}` com `version` no corpo; 409 `VERSION_CONFLICT` vira `ApiProblem`.
- erro: nenhum além de A3.
- fonte: decisão do Joel de 20/11/2026 (substitui o `If-Match` de D9 para pessoa).
- camada: visual (leitura de código)

### A5: código de pessoas não usa dados falsos
- entrada: busca por `mock-data` em `apps/web/**` (fora `node_modules`).
- domínio: código de pessoas.
- saída: nenhuma importação.
- erro: nenhum.
- fonte: done do E9-T15.
- camada: visual (leitura de código)

## Estados de tela

Não se aplica (sem tela). Os estados de erro, vazio e carregando ficam nas telas F08 a F10, que tratam o `ApiProblem`.

## Riscos
- 401 com autenticação ligada desvia para `/login` (acrescentado pela E14-F06, `redirectOnUnauthorized`).
