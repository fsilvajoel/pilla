# PRD-006 — Filtro de pagamentos por nome da pessoa

| Campo | Valor |
|---|---|
| Status | Aprovado |
| Dono | Joel |
| Criado | 2026-12-21 |
| Relacionados | [PRD-001](PRD-001-mvp-gestao-emprestimos.md), [RFC-004](../rfc/RFC-004-api-e-eventos.md), [ADR-0002](../adr/0002-monolito-modular.md), [ADR-0007](../adr/0007-controle-de-acesso-por-papeis.md), [ADR-0012](../adr/0012-idioma-codigo-ingles-docs-portugues.md), [ADR-0017](../adr/0017-estrategia-de-testes.md) |

---

## 1. Problema

Na tela do ADMIN `/pagamentos` (fila de conferência, RF-20 a RF-22), o filtro de texto é "Contrato (id)" e exige colar um UUID. Ninguém sabe o UUID de cabeça, então o filtro é impraticável no dia a dia. O dono (Joel) pediu para trocar o filtro por ID pelo nome de quem fez o pagamento — a pessoa do contrato (coluna `person_id` do pagamento; a lista já mostra o nome).

## 2. Objetivo

Permitir filtrar a fila de pagamentos pelo nome do cliente, com casamento parcial e sem diferenciar maiúsculas nem acentos, mantendo filtros por situação, contrato e paginação por cursor.

## 3. Escopo e fora de escopo

### No escopo

- Substituir o campo "Contrato (id)" por "Cliente (nome)" no formulário GET da tela `/pagamentos`.
- Novo parâmetro opcional `personName` em `GET /payments`: texto aparado, de 1 a 100 caracteres; vazio não envia o parâmetro.
- Casamento parcial, sem diferenciar maiúsculas nem acentos (mesma regra da busca de pessoas: `foldText`/`translate`, com escape de `%` e `_`); homônimos aparecem todos.
- Combinação (E) com `status`, `loanId` e `cursor`. Sem pessoa correspondente: lista vazia, 200, sem erro. Ordem e cursor inalterados.
- `loanId` continua na API e na URL (links "Pagamentos do contrato", "Conferir" e formulário de pagamento dependem dele); com `loanId` na URL, o filtro preserva o contrato (campo oculto) e o botão "Todos os contratos" continua.
- "Carregar mais" preserva `personName`; há botão para limpar o nome.
- Somente ADMIN (a rota já é).

### Fora do escopo

- Busca por CPF ou número do contrato; autocomplete; filtros do portal do cliente; busca enquanto digita; migração de banco.

## 4. Requisitos funcionais

- **RF-220:** `GET /payments` aceita o parâmetro opcional `personName` (texto aparado, 1 a 100 caracteres).
- **RF-221:** O filtro casa nomes parcialmente, ignorando maiúsculas e acentos, com escape de `%` e `_`.
- **RF-222:** `personName` combina (E) com `status`, `loanId` e `cursor`.
- **RF-223:** Sem pessoa correspondente, retorna lista vazia com status 200 e sem erro; ordem e cursor não mudam.
- **RF-224:** A tela substitui "Contrato (id)" por "Cliente (nome)"; formulário GET sem JavaScript.
- **RF-225:** `loanId` continua na URL e na API; só deixa de ser um campo digitável.
- **RF-226:** "Carregar mais" preserva `personName`; há botão para limpar o nome.
- **RF-227:** A rota continua restrita ao papel ADMIN.

## 5. Critérios de aceitação

- **CA-PF-01:** `GET /payments?personName=silva` retorna pagamentos de pessoas cujo nome casa com "silva" (parcial, sem maiúsculas/acentos), status 200.
- **CA-PF-02:** sem `personName`, não há filtro por pessoa (comportamento de hoje); a API rejeita (400) `personName` vazio ou só com espaços.
- **CA-PF-03:** `personName` com mais de 100 caracteres é rejeitado (erro de validação do schema).
- **CA-PF-04:** `GET /payments?personName=silva&status=PENDING_REVIEW` combina ambos os filtros (E).
- **CA-PF-05:** `GET /payments?personName=naoexistente` retorna lista vazia, status 200, sem erro.
- **CA-PF-06:** Com `loanId` na URL, adicionar `personName` preserva o contrato no filtro.
- **CA-PF-07:** "Carregar mais" com `personName` preenchido continua a paginação pelo mesmo nome.
- **CA-PF-08:** Acesso sem papel ADMIN à rota é rejeitado (mesma regra de hoje).
- **CA-PF-09:** A tela envia o parâmetro apenas quando o nome não estiver vazio.
- **CA-PF-10:** O botão "Limpar" remove o nome e refaz a consulta sem `personName`.
- **CA-PF-11:** `personName=JOAO` encontra "João"; `%` e `_` são tratados como texto literal.

## 6. ADRs e RFCs

Nenhuma ADR nova nem substituída (não há decisão arquitetural nova: usa a interface pública da ADR-0002). A [RFC-004](../rfc/RFC-004-api-e-eventos.md) ganha o parâmetro `personName` na linha de `GET /payments`.

Fronteira de módulos (ADR-0002): `payments` não lê a tabela de `people`; o módulo `people` expõe na interface pública uma função que devolve os ids das pessoas cujo nome casa.

## 7. Riscos

- O nome vai na query string e pode aparecer em log de acesso (`GET /people?search=` já faz isso hoje).
- Muitas pessoas casando com um texto curto (aceitável no porte atual).

## 8. Decisões (confirmadas por Joel em 21/12/2026)

- (a) "Quem fez o pagamento" é o cliente do contrato.
- (b) Manter o filtro por contrato só via link.
- (c) A tela continua abrindo em "Pendente de conferência": a busca por nome respeita a situação escolhida; para ver o histórico da pessoa, escolher "Todos".
