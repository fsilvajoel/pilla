# PRD-004 — Tabela da simulação no layout padrão

| Campo | Valor |
|---|---|
| Status | Rascunho |
| Dono | Joel |
| Criado | 2026-12-18 |
| Relacionados | [PRD-001](PRD-001-mvp-gestao-emprestimos.md), [PRD-002](PRD-002-gerenciamento-administradores.md), [RFC-003](../rfc/RFC-003-stack-tecnologica.md), [RFC-004](../rfc/RFC-004-api-e-eventos.md), [ADR-0012](../adr/0012-idioma-codigo-ingles-docs-portugues.md), [ADR-0013](../adr/0013-estado-no-frontend.md), [ADR-0017](../adr/0017-estrategia-de-testes.md) |

---

## 1. Problema

**Evidência (print do Joel, anexado):** na simulação com R$ 10.000,00, taxa 10% ao mês, 10 parcelas, mensal, o resumo aparece como texto solto, sem formatação: "Total a receber R$ 20.000,00", "Juros R$ 10.000,00", "Parcela 10 × R$ 2.000,00", cada rótulo e valor em linhas separadas. A tabela tem as colunas Nº, Vencimento, Principal, Juros e Parcela coladas, sem espaçamento nem alinhamento (cabeçalho "NºVencimentoPrincipal Juros Parcela"; nas linhas "1.000,002.000,00" aparecem grudados). Os valores estão corretos; o problema é só de apresentação.

Na tela de simulação de empréstimo (`/emprestimos/simular`), o cronograma de parcelas é renderizado como uma `<table>` HTML crua (sem classes de estilo), e o resumo (`<dl>`) também está sem formatação visual. Embora os dados retornados pelo cálculo estejam corretos, a apresentação foge ao padrão visual do restante da aplicação administrativa.

O componente padrão de tabelas do projeto é o `DataTable` (`apps/web/components/shared/data-table.tsx`), construído sobre os componentes `ui/table` do shadcn/ui. Ele já é usado nas tabelas de detalhe do contrato, listagem de empréstimos, pagamentos, pessoas e extrato. A simulação deve adotar o mesmo componente para garantir consistência visual (cabeçalho, bordas, hover, rolagem horizontal em tela estreita).

---

## 2. Objetivo

Substituir a tabela crua e o resumo sem estilo da simulação pelo componente `DataTable` e pelo padrão visual de `<dl>` usado no detalhe do contrato (`loan-detail-view.tsx`), sem alterar nenhum cálculo, dado ou regra de negócio.

**Resultado esperado:** a simulação exibe o cronograma com as mesmas 5 colunas (Nº, Vencimento, Principal, Juros, Parcela), mesmos valores e formatos atuais (R$ via `formatReais`, data `dd/mm/aaaa`), usando `DataTable`; o resumo segue o padrão `grid grid-cols-2 gap-4 sm:grid-cols-5` com `dt text-sm text-muted-foreground` e `dd font-medium`. A aceitação visual é manual (desktop e celular), conforme ADR-0017 (emenda 19/11).

---

## 3. Escopo e fora de escopo

### Incluído

- Substituir a `<table>` crua em `loan-simulation.tsx` (linhas 176–197) por `<DataTable>` com colunas declaradas em `const columns` (seguindo o padrão de `loan-detail-view.tsx`).
- Definir `emptyText` apropriado para o cronograma vazio (ex.: "Sem parcelas.").
- Estilizar o resumo `<dl>` (linhas 162–175) no padrão do detalhe do contrato (`loan-detail-view.tsx:102–109`).
- Manter os mesmos formatos: `formatReais` para valores monetários, `formatDate` (local `dd/mm/aaaa`) para datas.
- Chave de linha: `line.number` (já usado hoje).
- Ajuste mínimo no e2e `loan-simulation.e2e.ts` **apenas se** ele depender de seletores `table`/`th` da marcação crua; caso contrário, não alterar.
- Garantir que `pnpm typecheck` e `pnpm lint` passem.

### Fora de escopo

- Lógica de cálculo (`simulation.ts` intocado).
- Campos do formulário de simulação.
- Mudar a API do `DataTable` além do necessário (decidido: sem props de alinhamento/largura).
- Migrar outras tabelas cruas do portal (`portal-payments.tsx`, `portal-installments.tsx`, `home/collect-first.tsx`).
- Linha de totais (rodapé) no cronograma (decidido: não incluir).
- Bug do rascunho de contrato (outro PRD).

---

## 4. Requisitos funcionais

| ID | Requisito |
|---|---|
| RF-01 | O cronograma da simulação deve ser renderizado exclusivamente via `DataTable`; não deve permanecer nenhuma `<table>` crua em `loan-simulation.tsx`. |
| RF-02 | As colunas do cronograma devem ser, nesta ordem: **Nº**, **Vencimento**, **Principal**, **Juros**, **Parcela**. |
| RF-03 | Os valores monetários devem usar `formatReais` (ex.: `R$ 1.234,56`); as datas devem usar o formato `dd/mm/aaaa` (função `formatDate` local). |
| RF-04 | A chave de linha (`getRowKey`) deve ser `line.number` (conforme uso atual). |
| RF-05 | O texto de vazio (`emptyText`) deve ser "Sem parcelas." (ou equivalente em pt-BR). |
| RF-06 | O resumo (`<dl>`) deve usar o layout `grid grid-cols-2 gap-4 sm:grid-cols-5` com `<dt className="text-sm text-muted-foreground">` e `<dd className="font-medium">`, igual ao `loan-detail-view.tsx`. |
| RF-07 | O e2e `loan-simulation.e2e.ts` deve continuar passando. Atenção: ele usa os seletores `dl > dt` e `dl > dt + dd` (linhas 20-21), que exigem `dt`/`dd` filhos diretos do `dl`; se o resumo ganhar `<div>` por item como no detalhe do contrato, o seletor do e2e precisa de ajuste mínimo (ou o resumo mantém `dt`/`dd` diretos com as mesmas classes). |
| RF-08 | Nenhum `any`, `@ts-ignore`, `eslint-disable`, `.only/.skip`, `console.`, ou TODO sem ID no código alterado. |

---

## 5. Critérios de aceitação verificáveis

| Critério | Como verificar |
|---|---|
| Cronograma usa `DataTable` | Inspecionar `loan-simulation.tsx`: não há `<table>`, `<thead>`, `<tbody>`, `<tr>`, `<th>`, `<td>` cruas no bloco de resultado; há import e uso de `<DataTable>`. |
| Colunas, ordem, valores e formatos idênticos | Comparar com o print do problema (colunas coladas) e com o comportamento anterior, em desktop e celular: colunas com espaçamento e sem texto grudado; 5 colunas na ordem certa, valores em R$, datas `dd/mm/aaaa`, mesma numeração de parcelas. |
| Visual consistente com tabelas padrão | Verificação manual: cabeçalho, bordas, hover de linha, rolagem horizontal em viewport estreita (≤ 375 px) idênticos a `loan-detail-view.tsx` e `loans-table.tsx`. |
| Resumo no padrão do detalhe do contrato | Verificação manual: `<dl>` com grid responsivo, labels em `text-sm text-muted-foreground`, valores em `font-medium` e `R$`. |
| `pnpm typecheck` e `pnpm lint` passam | Rodar os comandos na raiz do monorepo; zero erros. |
| e2e da simulação passa | Rodar `pnpm e2e` (ou `pnpm test:e2e`); o teste `loan-simulation.e2e.ts` passa sem alterações ou com ajuste mínimo de seletor. |
| Sem `any`/disable/console/TODO | `grep -r` nos arquivos alterados não encontra ocorrências. |

---

## 6. Riscos

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| O e2e usa seletores `table`/`th`/`td` da marcação crua e quebra | Média | Baixo (teste único) | Verificar o e2e antes de codar; se depender de marcação crua, ajustar seletor para `DataTable` (ex.: `page.getByRole("table")` continua funcionando pois `DataTable` renderiza `<table>` internamente). |
| `DataTable` não suporta alinhamento à direita de colunas numéricas | Alta | Baixo (estético) | Pergunta #2 (decidido: não alterar o `DataTable`); como não suporta, manter alinhamento padrão (esquerda) e registrar como limitação conhecida. Não bloquear a entrega. |
| Inconsistência visual sutil (padding, fonte) entre `DataTable` e o `<dl>` estilizado | Baixa | Baixo | Usar exatamente as mesmas classes do `loan-detail-view.tsx`; conferir visualmente em desktop e celular. |
| Restyle do `<dl>` com `<div>` por item quebra `dl > dt` do e2e (linhas 20-21) | Média | Baixo | Manter `dt`/`dd` filhos diretos do `dl` ou ajustar o seletor no mesmo PR. |
| Quebra de `typecheck` por tipo de `Schedule` importado de `@pilla/finance` | Baixa | Médio | Importar `ScheduledInstallment` de `@pilla/finance` para tipar `Row` no `DataTable`; o tipo já é usado em `simulation.ts`. |

---

## 7. Perguntas em aberto

1. **Estilizar também o resumo `<dl>`?**
   **Decidido:** sim, no padrão do detalhe do contrato (`loan-detail-view.tsx:102–109`).

2. **`DataTable` ganha alinhamento numérico à direita / largura?**
   **Decidido:** não. Manter a API atual do `DataTable`, sem props extras e sem alinhamento à direita agora.

3. **Linha de totais (rodapé) no cronograma?**
   **Decidido:** não incluir.

4. **O que o e2e atual verifica da tabela?**
   Verifica o resumo via `dl > dt` / `dl > dt + dd` (linhas 20-21: "Total a receber", "Juros", "Parcela") e a ausência de tabela no erro de vencimento passado (linha 30: `getByRole("table")` com contagem 0). `getByRole("table")` continua funcionando com `DataTable`. O seletor `dl > dt` só quebra se a marcação do resumo mudar a hierarquia (relevante porque a pergunta 1 foi decidida como "sim"); ajustar o seletor no mesmo PR ou manter `dt`/`dd` diretos.
