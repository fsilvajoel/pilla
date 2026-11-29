# E18-F06: Chave Pix da conta

## Escopo
`PUT /accounts/{id}/pix-key` `{pixKeyId | null}` (versão `If-Match`, auditoria ADMIN) e `pixKeyId` na lista de contas.
Tela Caixa: escolher a chave entre as de uma pessoa; recomenda chave aleatória.

## Critérios de aceite
- A1. Chave inexistente 422; conta inexistente 404; versão antiga 409. A2. `null` desvincula. A3. Auditoria gravada.

## Dependências
Nenhuma: cria a própria consulta `people/public/pix-key-exists.ts` (F02 cria outra, do recebedor).
