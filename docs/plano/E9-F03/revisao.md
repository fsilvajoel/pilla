# Refinamento funcional E9-F03

refinador: refiner
rodada: 1

## Requisitos
- [x] Todo `A<n>` é observável e está no molde fixo (entrada, domínio, saída, erro, fonte, camada).
- [x] Toda regra tem fonte; toda entrada externa tem linha na tabela de domínio, com rejeição e erro exato.
- [x] Contrato, arquivos de produção, dependências e arquivos de teste previstos bastam para escrever os testes e implementar sem adivinhar.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T04 | ajustado | ajustado |
| E9-T05 | ajustado | ajustado |
| E9-T06 | ajustado | ajustado |

## Veredito
ajustado

## Mudanças
- `docs/plano/E9-F03/plano.md`: completou tipos, imports e assinaturas dos schemas exportados (fonte: plano da feature e contrato fornecido em `packages/schemas/src/api/people/`).
- `docs/plano/E9.yaml` E9-T04: corrigiu refs, readFirst, allowedPaths, testes protegidos e DoD para schemas, CPF nullable, PATCH nullable e `DUPLICATE_CPF` (fonte: decisão Joel de 20/11 e D8).
- `docs/plano/E9.yaml` E9-T05: incluiu os testes de schema no escopo, corrigiu referrer para 404, remoção de normalização mascarada, busca sem acentos, limites, concorrência por `version` e CPF duplicado; adicionou `expect-red` (fonte: decisões Joel de 20/11 e plano E9-F03).
- `docs/plano/E9.yaml` E9-T06: incluiu `person-list.ts` no allowedPaths, listou readFirst e testes protegidos, e alinhou o DoD à implementação sem `If-Match`, `428` ou `ETag` (fonte: decisão Joel de 20/11).
- `docs/plano/E9-F03/plano.md`: removeu pendências técnicas já resolvidas pelos cartões (fonte: ajustes de escopo desta rodada).

## Pendências de PM
- nenhuma

## Revisão de consistência (20/11)
- Formato de `plano.md` alinhado ao dos planos commitados (`### A<n>: título`, `- entrada:` sem negrito; coluna Domínio na tabela de produção).
- `E9.yaml`: E9-T04 ganhou `problem.ts` em `allowedPaths` e perdeu `people.test.ts` de `protectedTests` (o arquivo nasce no E9-T05); E9-T05 perdeu o check `pnpm gate expect-red` (o gate é do orquestrador; E9-F02 não o usa no cartão).
## Pendências
- Decisões do Joel de 20/11 citadas no plano (`version` no corpo em vez de `If-Match`, `DUPLICATE_CPF` ok em D8, sem normalização de CPF/telefone mascarado, CPF nulo no resumo, `null` limpa opcionais) não estão registradas em `E9.md` nem em `pendencias-pm.md`; `E9.md` D9 e RFC-004 §2/§6 ainda exigem `If-Match`. Registrar antes da etapa tests.
- Sem esboço (`stub`) de E9-F03 no repositório; a etapa tests precisa dele (como na E9-F02).
- Os schemas `update-person.ts`, `person-list-query.ts` e `person-response.ts` ainda não existem neste branch (o `update-person.ts` do commit c1f5148 está só no `exp/e9-contracts`); o E9-T04 os cria.

---

# Revisão dos testes E9-F03 (etapa `testReview`)

revisor: Claude Sonnet (revisão independente, 24/11/2026). Só leitura; nenhum código ou teste alterado.
arquivos: `packages/schemas/src/api/people/people.test.ts`, `apps/api/src/people/http/people.http.test.ts`.

## Veredito: approved (sem bloqueante; 4 importantes a tratar)

## Cobertura dos critérios
| Critério | Teste | Situação |
|---|---|---|
| A1 (C1) | `people.http.test.ts` "C1 (A1)": 201, `Location`, corpo exato, linha no banco com nulos | coberto |
| A2 (C2) | 9 rejeições com `it.each` (campo exato), nome aparado, vários campos de uma vez, `countAll() === 0` | coberto, ver I1 e I3 |
| A3 (C3) | 409 exato, uma só linha com o CPF, segunda id não gravada | coberto |
| A4 (C4) | indicador existente grava `referred_by_id`; inexistente 404 exato e nada criado | coberto |
| A5 (C5) | lista exata, `cpf: null`, inativa fora, banco vazio | coberto |
| A6 (C6) | 'jose', 'JOSÉ', '529.982', '529', busca mista, formato do item | coberto, ver I5 |
| A7 (C7) | percurso Bia, Davi, Eva com cursor opaco, 7 limites ruins, cursor malformado | coberto |
| A8 (C8) | `personDetailResponse` (ver I1), 404 exato | coberto |
| A9 a A11 (C9 a C11) | null limpa e versão 4, campo ausente não muda, 7 PATCH inválidos sem alterar a linha, 409 VERSION_CONFLICT sem mudar, 400 sem version e sem ETag, DUPLICATE_CPF mantendo CPF e versão | coberto |

Banco é PGlite migrado de verdade e o `AppModule` real; o único mock é `newId` (fila controlada, previsto no plano para fixar o `Location`). Asserções exatas (`toEqual` em corpo e em `Problem`), com checagem do estado no banco após falha. Bom.

## Achados
### Importante
- **I1: plano desatualizado em relação aos testes.** A2/C2 do plano mandam recusar CPF e telefone mascarados (400), mas o teste "C2 (A2): CPF e telefone mascarados são normalizados" e o `people.test.ts` ("create normaliza máscara", "update aceita o mesmo CPF mascarado") exigem normalização, e a implementação os satisfaz. Do mesmo modo A8/C8 descrevem a resposta básica, enquanto o teste exige a ficha (E9-F05 substituiu). Correção: atualizar A2/C2 e A8/C8 do `plano.md` para o comportamento vigente (ou marcar como superados), para o gate de rastreio não apontar critério sem teste.
- **I2: ID da rota não validado em `PATCH /people/:id`.** O domínio do plano exige UUID v7 em GET e PATCH; há 400 testado no GET (E9-F05 C5) mas nenhum para `PATCH /people/abc` nem para UUID v4. Também falta `referredById` malformado (não UUID v7) no POST. Correção: `it.each(["abc", UUID_V4])` no PATCH esperando `expectValidationFailed(res, ["param"])` e um caso `referredById: "abc"` esperando `["referredById"]`.
- **I3: limites sem teste positivo e sem rejeição.** Só 151 caracteres no nome é testado. Faltam: nome com 150 aceito e 1 caractere aceito; e-mail com 254 aceito e 255 recusado; `notes` com 2000 aceito, 2001 e só espaços recusados; `birthDate` inválida (`2026-02-30`); telefone mascarado do plano (`(11) 99999-0000`) recusado ou normalizado conforme I1. Sem isso, um `max` trocado passa nos testes.
- **I4: PATCH sem casos de borda.** Faltam: PATCH só com `{ version }` (efeito esperado: sem mudança ou versão +1? o plano não diz; fixar no plano e testar); PATCH com o próprio CPF (não pode dar `DUPLICATE_CPF`); `version` maior que a corrente (409); PATCH de e-mail inválido.

### Nit
- `people.test.ts:15-22`: o `import()` dinâmico com `@vite-ignore` é resíduo da fase vermelha; `person-response.ts` existe, trocar por import estático (hoje um erro de caminho vira falha silenciosa de `mod.personResponse`).
- C6: o desempate por id na ordenação (mesmo `lower(full_name)`) não é exercitado; acrescentar duas pessoas com o mesmo nome e conferir a ordem por id.
- Camadas: A2 (parser de CPF e telefone) é só `unit`; o skill pede `prop` para parser, mas os schemas vêm de `common.ts`, já testado fora desta feature. Registrar a dispensa.
- Estado: `scenarios` vazio e sem `testShas`; `tests-reviewed` ainda não rodou. Assinar depois que I1 a I4 forem tratados (o sha muda).
