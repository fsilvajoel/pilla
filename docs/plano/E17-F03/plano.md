# E17-F03: Busca global (`GET /search`)

Plano geral e decisões: [E17.md](../E17.md) (D3). Modelo: campo "Buscar pessoa, CPF ou contrato…" no header de
[`docs/estudo/painel-admin/`](../../estudo/painel-admin/).

## Escopo
- Schema Zod em `packages/schemas/src/api/core/search.ts`: query `q` (2 a 60 caracteres, aparado); resposta
  `{ results: [{ kind: "person" | "loan", id, label, detail }] }`, no máximo 8.
- Portas de leitura novas: `people/public` (por nome, parcial e sem acento; por CPF exato em `persons.cpf` quando `q`
  tem 11 dígitos depois de tirar pontuação) e `lending/public` (por código do contrato).
- Controller no `core` que só agrega as portas (não toca tabela nenhuma).

## Critérios de aceite
- A1. Nome parcial acha a pessoa ignorando maiúscula e acento.
- A2. CPF com ou sem máscara acha a pessoa; `detail` mostra só os 3 últimos dígitos, nunca o CPF inteiro.
- A3. Código de contrato acha o contrato; `label` = código, `detail` = nome da pessoa e situação.
- A4. Ordem: correspondência exata primeiro, depois pessoas, depois contratos; corta em 8.
- A5. `q` com menos de 2 ou mais de 60 caracteres: 400 `VALIDATION_FAILED`. Sem sessão admin: 401/403.
- A6. Pessoa com CPF vazio (importados) aparece na busca por nome sem quebrar o `detail` (mostra `—`).

## Riscos
- Vazar CPF no log ou na resposta: teste verifica que a resposta não contém os 11 dígitos.
- Busca por nome lenta: `lower(translate(...))` com o mapa de acentos do `people` (`domain/fold-text.ts`) basta no
  tamanho atual; índice só se medir lentidão.

## Dependências
Nenhuma feature desta entrega.

## Estado do código
Implementada. O `people` guarda o CPF em claro com índice único; o `cpf_hash` (SHA-256) existe só no log do portal
(`access`), por isso a busca por CPF é igualdade exata em `persons.cpf`. Evidência: `apps/api/src/core/http/search.controller.ts`,
`apps/api/src/core/http/search.http.test.ts`, `apps/api/src/core/domain/search-results.test.ts` e
`apps/web/lib/api/search.test.ts`; a busca no frontend é implementada em `apps/web/components/shared/global-search.tsx`.
