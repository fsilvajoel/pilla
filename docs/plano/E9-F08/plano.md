# Plano E9-F08: lista e busca de pessoas (/pessoas)

Plano escrito no refinamento (rodada 1), **depois** da implementação (commit e46e4ed), a partir do cartão E9-T17 em
`docs/plano/E9.yaml` e do código. Fontes: PRD-001 RF-04, ADR-0013, RFC-004 §2 (`GET /people?search=&cursor=`),
`docs/plano/E9.md` D4, D6 e D8.

## Escopo

Entra (E9-T17): Server Component `/pessoas` lendo a API; tabela com nome, CPF mascarado, telefone, situação e link para
a ficha; busca que grava `?search=` e repassa à API; "Carregar mais" pelo cursor; `loading.tsx` com Skeleton.

Fora: cadastro e edição (F09), ficha (F10), filtros além da busca, ordenação escolhida pelo usuário.

## Arquivos de produção

Fora do fluxo de feature (ADR-0017, emenda de 19/11): só tela, todos `dispensa-estilo`; sem teste de tela. Os critérios
abaixo são a lista da revisão visual no navegador.

| Arquivo | Domínio |
|---|---|
| `apps/web/app/(admin)/pessoas/page.tsx` | não |
| `apps/web/app/(admin)/pessoas/loading.tsx` | não |
| `apps/web/components/people/people-table.tsx` | não |
| `apps/web/components/people/people-search.tsx` | não |
| `apps/web/components/people/people-skeleton.tsx` | não |
| `apps/web/components/people/format.ts` | não (`formatCpf`, `formatPhone`, com teste unitário próprio) |

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada.

### A1: lista mostra as pessoas com link para a ficha
- entrada: abrir `/pessoas` com o seed carregado.
- domínio: pessoas ativas e inativas, com e sem CPF.
- saída: `PageHeader` "Pessoas" com o botão "Nova pessoa"; tabela com Nome, CPF (`000.000.000-00`, "—" se nulo), Telefone, Situação (Badge "Ativa"/"Inativa") e Ficha (link "Abrir ficha" para `/pessoas/{id}`).
- erro: nenhum.
- fonte: RF-04; D6.
- camada: visual

### A2: busca por nome ou CPF
- entrada: digitar "  maria " no campo "Buscar por nome ou CPF" (aria-label "Buscar pessoas") e enviar.
- domínio: texto livre; vazio.
- saída: URL `/pessoas?search=maria` (o texto vai sem espaços nas pontas e sem outra transformação; a API decide nome, CPF e acentos); busca vazia volta à lista completa.
- erro: nenhum.
- fonte: RF-04; done do E9-T17 ("passes it as is"); resposta do Joel de 19/11 (busca ignora acentos, na API).
- camada: visual

### A3: "Carregar mais" pelo cursor
- entrada: lista com mais itens que a página da API.
- domínio: `nextCursor` presente e ausente.
- saída: com `nextCursor`, botão "Carregar mais" leva a `/pessoas?search=...&cursor=...` e mostra a página seguinte; sem `nextCursor`, sem botão.
- erro: nenhum.
- fonte: RFC-004 §2 (paginação por cursor); done do E9-T17.
- camada: visual

### A4: estado vazio
- entrada: lista sem pessoas; e uma busca sem resultado.
- domínio: `items` vazio na primeira página.
- saída: `EmptyState` com "Nenhuma pessoa cadastrada ainda." (sem busca) ou "Nenhuma pessoa encontrada para essa busca." (com busca), e o botão "Nova pessoa".
- erro: nenhum.
- fonte: done do E9-T17 (EmptyState com "Nova pessoa").
- camada: visual

### A5: estado carregando
- entrada: abrir `/pessoas` com a API lenta.
- domínio: navegação até a resposta.
- saída: `PageHeader` e Skeleton da tabela (`loading.tsx`).
- erro: nenhum.
- fonte: done do E9-T17.
- camada: visual

### A6: estado de erro
- entrada: abrir `/pessoas` com a API parada ou devolvendo 5xx.
- domínio: falha de rede e 5xx.
- saída: mensagem curta em português com opção de tentar de novo, dentro da casca do ADMIN.
- erro: hoje cai na tela de erro padrão do Next (sem `error.tsx`): **DEF-008**.
- fonte: done do E9-T17 ("error states render").
- camada: visual

### A7: sem erro no console
- entrada: percorrer A1 a A5.
- domínio: toda a tela.
- saída: nenhum erro no console do navegador.
- erro: nenhum.
- fonte: done do E9-T17.
- camada: visual

## Riscos
- "Carregar mais" troca a página (não acumula as linhas anteriores) e não há volta à primeira página além do navegador
  ou de uma nova busca: pendência de PM (ver `revisao.md`).
- Telefone fora de 10/11 dígitos (ex.: `+5511987654321`, formato da API) aparece sem máscara: comportamento fixado no
  teste de `format.ts`; pendência de PM.
