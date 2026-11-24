# Plano E9-F12: link "Criar contrato" da ficha para rota existente

Plano escrito no refinamento (rodada 1), **depois** da implementação (commit dce0924), a partir do cartão E9-T23 em
`docs/plano/E9.yaml` e do código. Fontes: `docs/plano/E9.md` D4 e D7.

## Escopo

Entra (E9-T23): o botão "Criar contrato" da ficha apontava para `/pessoas/[id]/contratos/novo`, rota que não existe;
passa a apontar para `/emprestimos/novo`.

Fora: abrir o novo contrato já com a pessoa escolhida (não há parâmetro na rota de empréstimos); listar contratos na
ficha (D7).

## Arquivos de produção

Fora do fluxo de feature (ADR-0017, emenda de 19/11): só `apps/web/components/people/person-sheet.tsx`
(`dispensa-estilo`, domínio não). Sem teste de tela.

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada.

### A1: "Criar contrato" abre rota existente
- entrada: na ficha, clicar "Criar contrato" no card "Contratos".
- domínio: qualquer pessoa.
- saída: abre `/emprestimos/novo`.
- erro: nenhum.
- fonte: done do E9-T23.
- camada: visual

### A2: nenhum link da ficha leva a 404
- entrada: clicar em todos os links da ficha (indicador, indicados, "Editar pessoa", "Criar contrato").
- domínio: pessoa com indicador e indicados.
- saída: toda rota abre; nenhuma página não encontrada.
- erro: nenhum.
- fonte: done do E9-T23.
- camada: visual

## Estados de tela
Não se aplica: mudança só de destino de link; vazio, carregando e erro da ficha estão na F10.

## Riscos
- O formulário de empréstimo abre sem a pessoa da ficha preenchida; o usuário escolhe de novo. Melhoria, não defeito.
