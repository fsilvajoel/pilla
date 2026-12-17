# E17-F06: Busca global no header

Plano geral e decisões: [E17.md](../E17.md) (D3). Modelo: header de [`docs/estudo/painel-admin/`](../../estudo/painel-admin/).

## Escopo
- Função `searchAll(q)` em `apps/web/lib/api/search.ts` (com teste da função de cliente).
- Campo no header de `admin-shell.tsx` usando o `Command` do shadcn (paleta): atalho `/` foca, digitação com espera
  de 250 ms, resultados agrupados em Pessoas e Contratos, Enter abre `/pessoas/{id}` ou `/emprestimos/{id}`.
- No celular vira ícone de lupa que abre a paleta em tela cheia.

## Critérios de aceite
- A1. `/` foca a busca de qualquer tela admin, exceto quando o foco já está num campo de texto.
- A2. Menos de 2 caracteres não chama a API.
- A3. Esc fecha; setas navegam; Enter abre.
- A4. Sem resultado: "Nada encontrado para …".

## Dependências
E17-F03, E17-F04.

## Estado do código
Implementada. Busca da API em `apps/web/lib/api/search.ts`, lógica/clientes em
`apps/web/lib/global-search.test.ts` e `apps/web/lib/api/search.test.ts`, ações em
`apps/web/app/(admin)/search/actions.ts` e componente em `apps/web/components/shared/global-search.tsx`.
