# Plano E9-F13: erros da API nos dialogs de endereço e PIX

Plano escrito no refinamento (rodada 1), **depois** da implementação (commits ed96f50, 402a142 e 5acf404), a partir
do cartão E9-T24 em `docs/plano/E9.yaml` e do código. Fontes: PRD-001 RF-02, RFC-004 §6 (problem+json),
`docs/plano/E9.md` D6 e D7.

## Escopo

Entra (E9-T24): as 8 ações de endereço e PIX (incluir, editar, excluir, tornar principal) devolvem resultado no
formato `PersonActionResult` via `toActionError`, sem lançar; os dialogs mostram os `fieldErrors` sob os campos e uma
mensagem para o resto, ficando abertos; 404 em item já removido mostra mensagem e recarrega a lista.

Fora: novas regras de validação (continuam na API e em `@pilla/schemas`).

## Arquivos de produção

Fora do fluxo de feature (ADR-0017, emenda de 19/11). `actions.ts` tem teste unitário próprio
(`app/(admin)/pessoas/actions.test.ts`: "erro 4xx da API volta como resultado sem revalidar" e "404 revalida a página
para sumir o item"); as telas são `dispensa-estilo`, sem teste de tela.

| Arquivo | Domínio |
|---|---|
| `apps/web/app/(admin)/pessoas/actions.ts` (`runMutation`) | não |
| `apps/web/components/people/address-list.tsx`, `address-dialog.tsx` | não |
| `apps/web/components/people/pix-list.tsx`, `pix-dialog.tsx` | não |

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada.

### A1: ação não lança
- entrada: qualquer ação de endereço ou PIX com a API devolvendo 4xx.
- domínio: 400 com e sem erros por campo, 404, 409.
- saída: a ação devolve `{ ok: false, code, message, fieldErrors? }`; sucesso devolve `ok: true` e revalida a ficha; 4xx que não é 404 não revalida.
- erro: falha inesperada vira mensagem genérica, sem detalhe interno.
- fonte: done do E9-T24; RFC-004 §6.
- camada: unit (`actions.test.ts`) e visual

### A2: dialog mostra o erro e fica aberto
- entrada: salvar no dialog de endereço ou PIX um dado que a API recusa (ex.: chave PIX repetida, CEP inválido).
- domínio: erro com e sem `fieldErrors`.
- saída: erros por campo sob os campos; erro sem campo como mensagem no dialog; o dialog continua aberto com o que foi digitado.
- erro: exceção na chamada vira o toast "Não foi possível concluir a operação.".
- fonte: done do E9-T24.
- camada: visual

### A3: item já removido
- entrada: excluir ou tornar principal um endereço ou chave que outra aba já removeu.
- domínio: 404.
- saída: toast com a mensagem da API e a ficha recarregada sem o item.
- erro: nenhum.
- fonte: done do E9-T24.
- camada: unit (`actions.test.ts`, revalidação) e visual

### A4: carregando
- entrada: salvar, excluir ou tornar principal com a API lenta.
- domínio: transição em andamento.
- saída: botões da ação desabilitados até a resposta (sem duplo envio).
- erro: nenhum.
- fonte: done do E9-T21 (estados de tela) aplicado aos dialogs.
- camada: visual

## Estados de tela
Vazio e erro ao abrir a ficha estão na F10 (erro ao abrir: DEF-008).
