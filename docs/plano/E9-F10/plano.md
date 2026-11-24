# Plano E9-F10: ficha da pessoa com endereços e chaves PIX (/pessoas/[id])

Plano escrito no refinamento (rodada 1), **depois** da implementação (commits 0d33997 e 8d134ba), a partir do cartão
E9-T21 em `docs/plano/E9.yaml` e do código. Fontes: PRD-001 RF-02 e RF-04, ADR-0013, RFC-004 §2,
`docs/plano/E9.md` D4, D6 e D7.

## Escopo

Entra (E9-T21): ficha com dados, indicador e indicados (links), bloco de contratos vazio e botão "Editar pessoa";
404 da API mostra a página não encontrada; endereços e chaves PIX com inclusão e edição em Dialog, exclusão com
ConfirmDialog, principal com Badge e "Tornar principal" (a troca do principal é decidida pela API).

Fora: contratos de verdade (D7: "Nenhum contrato"; o link "Criar contrato" é a F12); mensagens de erro dos dialogs
(F13); cartão de acesso ao portal (E14).

## Arquivos de produção

Fora do fluxo de feature (ADR-0017, emenda de 19/11): telas `dispensa-estilo`; sem teste de tela. Os critérios
abaixo são a lista da revisão visual.

| Arquivo | Domínio |
|---|---|
| `apps/web/app/(admin)/pessoas/[id]/page.tsx` | não |
| `apps/web/app/(admin)/pessoas/[id]/loading.tsx` | não |
| `apps/web/app/(admin)/pessoas/[id]/not-found.tsx` | não |
| `apps/web/components/people/person-sheet.tsx` | não |
| `apps/web/components/people/address-list.tsx`, `address-dialog.tsx` | não |
| `apps/web/components/people/pix-list.tsx`, `pix-dialog.tsx` | não |
| `apps/web/components/people/brazilian-states.ts` | não (com teste unitário próprio) |
| `apps/web/app/(admin)/pessoas/actions.ts` (ações de endereço e PIX) | não |

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada.

### A1: dados, indicador e indicados
- entrada: abrir `/pessoas/{id}` de uma pessoa com indicador e com indicados.
- domínio: com e sem indicador; com e sem indicados.
- saída: cabeçalho com o nome e "CPF: 000.000.000-00"; botão "Editar pessoa"; "Indicado por" com link para a ficha do indicador; indicados com link; sem indicados mostra "Nenhuma indicação feita.".
- erro: nenhum.
- fonte: RF-04; D6.
- camada: visual

### A2: bloco de contratos vazio
- entrada: abrir a ficha.
- domínio: E9 não lê contratos (D7).
- saída: card "Contratos" com "Nenhum contrato cadastrado para esta pessoa." e o link "Criar contrato" (ver F12).
- erro: nenhum.
- fonte: D7.
- camada: visual

### A3: endereços
- entrada: "Adicionar endereço"; editar; excluir; "Tornar principal".
- domínio: nenhum, um e vários endereços; CEP de 8 dígitos (placeholder "00000000"); UF em lista.
- saída: inclusão e edição em Dialog (botões "Adicionar"/"Salvar"); exclusão pede confirmação em "Excluir endereço"; o principal tem Badge "Principal" e os outros, "Tornar principal"; sem endereços mostra "Nenhum endereço cadastrado.". A ficha é recarregada pela revalidação.
- erro: ver F13 (mensagens da API no dialog e em toast).
- fonte: RF-02; done do E9-T21.
- camada: visual

### A4: chaves PIX
- entrada: "Adicionar chave"; editar; excluir; "Tornar principal".
- domínio: tipos CPF, CNPJ, E-mail, Telefone e Chave aleatória; nenhuma, uma e várias chaves.
- saída: mesmo comportamento de A3, com "Excluir chave PIX" na confirmação e "Nenhuma chave PIX cadastrada." quando vazio.
- erro: ver F13.
- fonte: RF-02; done do E9-T21.
- camada: visual

### A5: pessoa inexistente
- entrada: abrir `/pessoas/{uuid-inexistente}`.
- domínio: 404 da API.
- saída: página "Pessoa não encontrada." com "Voltar à lista".
- erro: nenhum.
- fonte: done do E9-T21.
- camada: visual

### A6: estado carregando
- entrada: abrir a ficha com a API lenta.
- domínio: navegação até a resposta.
- saída: Skeleton da ficha (`[id]/loading.tsx`).
- erro: nenhum.
- fonte: done do E9-T21.
- camada: visual

### A7: estado de erro
- entrada: abrir a ficha com a API parada ou devolvendo 5xx.
- domínio: falha que não é 404.
- saída: mensagem curta em português com opção de tentar de novo.
- erro: hoje o erro é relançado e cai na tela padrão do Next (sem `error.tsx`): **DEF-008**.
- fonte: done do E9-T21 ("error states render").
- camada: visual

### A8: sem erro no console
- entrada: percorrer A1 a A7.
- domínio: toda a tela.
- saída: nenhum erro no console do navegador.
- erro: nenhum.
- fonte: done do E9-T21.
- camada: visual

## Riscos
- `personDetailResponse.cpf` não aceita nulo (só o resumo da lista aceita) e a ficha formata `person.cpf` direto.
  Hoje toda pessoa tem CPF; quando a importação (E16-F03) criar pessoa sem CPF, a ficha quebra. A memória de 20/11
  diz "ficha aceita CPF nulo, tela mostra —", o que ainda não vale para o detalhe. Pendência de PM (ver `revisao.md`).
