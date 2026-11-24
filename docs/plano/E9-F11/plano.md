# Plano E9-F11: e2e Playwright do fluxo de pessoas

Plano escrito no refinamento (rodada 1), **depois** dos testes (commit 01cecb3), a partir do cartão E9-T22
(test-author) em `docs/plano/E9.yaml` e de `apps/web/e2e/people.spec.ts`. Fontes: PRD-001 RF-01 a RF-04,
`docs/plano/E9.md`. A revisão dos testes (B1, I1 a I4) está em `revisao.md`.

## Escopo

Entra: e2e contra API e Postgres reais (compose, migrate e seed), cobrindo o caminho das features F08, F09 e F10.

Fora: estados de erro de rede e carregando (revisão visual nas features de tela); portal.

## Arquivos

| Arquivo | Papel |
|---|---|
| `apps/web/e2e/people.spec.ts` | 7 testes |
| `apps/web/playwright.config.ts` | configuração |

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada.

### A1: cadastro com indicador
- entrada: cadastrar pessoa escolhendo um indicador do seed.
- domínio: RF-01.
- saída: abre a ficha com "Indicado por" o indicador.
- erro: nenhum.
- fonte: done do E9-T22.
- camada: e2e

### A2: busca por CPF
- entrada: buscar a pessoa criada pelo CPF.
- domínio: RF-04.
- saída: a pessoa aparece na lista.
- erro: nenhum.
- fonte: done do E9-T22.
- camada: e2e

### A3: dois endereços e troca do principal
- entrada: incluir dois endereços e "Tornar principal" no segundo.
- domínio: RF-02.
- saída: Badge "Principal" passa para o segundo.
- erro: nenhum.
- fonte: done do E9-T22.
- camada: e2e

### A4: chave PIX
- entrada: incluir uma chave PIX.
- domínio: RF-02.
- saída: a chave aparece na ficha.
- erro: nenhum.
- fonte: done do E9-T22.
- camada: e2e

### A5: edição do telefone
- entrada: editar o telefone.
- domínio: RF-03.
- saída: telefone novo na ficha.
- erro: nenhum.
- fonte: done do E9-T22.
- camada: e2e

### A6: CPF repetido
- entrada: cadastrar com CPF existente.
- domínio: 409 `DUPLICATE_CPF`.
- saída: erro sob o campo CPF.
- erro: nenhum.
- fonte: done do E9-T22; D8.
- camada: e2e

### A7: console limpo
- entrada: percorrer o fluxo.
- domínio: todas as telas acima.
- saída: nenhum erro no console.
- erro: nenhum.
- fonte: done do E9-T22.
- camada: e2e

## Estados de tela
Vazio, carregando e erro ficam na revisão visual de F08, F09 e F10 (erro: DEF-008).
