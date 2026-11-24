# Refinamento funcional E9-F04

refinador: refiner
rodada: 1

## Requisitos
- [x] Todo `A<n>` é observável e está no molde fixo (entrada, domínio, saída, erro, fonte, camada).
- [x] Toda regra tem fonte; toda entrada externa tem linha na tabela de domínio, com rejeição e erro exato.
- [x] Contrato, arquivos de produção, dependências e arquivos de teste previstos bastam para escrever os testes e implementar sem adivinhar.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T07 | ajustado | ajustado |
| E9-T08 | ajustado | ajustado |

## Veredito
ajustado

## Mudanças
- `docs/plano/E9.yaml` E9-T07: ampliou `refs`, `readFirst` e `allowedPaths`; corrigiu `done` para C1–C22, exclusão sem promoção, validação PIX e chave repetida.
- `docs/plano/E9.yaml` E9-T08: alinhou `allowedPaths`, `protectedTests`, `readFirst` e `checks` ao plano e à migration; incluiu remoção da UNIQUE e proteção dos testes SQL.
- `docs/plano/E9-F04/plano.md`: removeu descrições divergentes sobre promoção, validação por tipo e UNIQUE PIX, mantendo as decisões aprovadas do Joel.

## Pendências de PM
- nenhuma

## Revisão de consistência (20/11)
- Formato de `plano.md` alinhado ao dos planos commitados (`### A<n>:`, `- entrada:` sem negrito); comando de migration corrigido para `db:regen pix_keys_allow_repeat people` (o `db:generate` do pacote roda só o módulo `core`), no plano e no check do E9-T08.
- `E9.yaml`: E9-T07 `readFirst` apontava `packages/schemas/src/api/common.ts` (não existe); agora `packages/schemas/src/common.ts`; removido trecho redundante do `done`.
## Pendências
- Decisões do Joel de 20/11 citadas no plano (PIX repetido sem UNIQUE, exclusão do principal sem promoção, `PATCH {}` aceito) não estão registradas em `E9.md` nem em `pendencias-pm.md`; `E9.md` D9 e RFC-004 §2/§6 ainda exigem `If-Match`. Registrar antes da etapa tests.
- `address.ts` e `pix-key.ts` (e `index.ts` exportando-os) só existem no commit c1f5148 / branch `exp/e9-contracts`, não neste branch; o plano diz "não criar nem alterar schemas" e o E9-T08 não tem `packages/schemas` em `allowedPaths`. Trazer o commit c1f5148 antes da etapa tests ou abrir cartão para os schemas.
- Sem esboço de E9-F04 no repositório; a etapa tests precisa dele (o done do E9-T07 diz "fail against the sketch").
- RFC-005 §3 (remoção do `UNIQUE (type, value)`) entra no E9-T08, mas a RFC e o teste SQL `pix-keys.test.ts` ainda têm a regra antiga até lá.

---

# Revisão dos testes E9-F04 (etapa `testReview`)

revisor: Claude Sonnet (revisão independente, 24/11/2026). Só leitura; nenhum código ou teste alterado.
arquivos: `apps/api/src/people/http/addresses.http.test.ts`, `apps/api/src/people/http/pix-keys.http.test.ts`, `apps/api/src/people/infra/pix-keys.test.ts`.

## Veredito: approved (sem bloqueante; 3 importantes)

## Cobertura dos critérios
| Critério | Teste | Situação |
|---|---|---|
| A1 (C1) | corpo exato, `Location`, sem `complement`, uma linha no banco | coberto |
| A2 (C2, C11) | 31 rejeições de POST por campo, 8 de PATCH, extras e `version`, corpo nulo; banco intacto | coberto, ver I2 |
| A3 (C3 a C6) | primeiro principal com `false`, segundo não toma, `true` desmarca, PATCH `true` transfere, isolamento entre pessoas; estado lido do banco | coberto, ver I1 |
| A4 (C7 a C10) | PATCH parcial, `{}` igual ao anterior, `false` no principal sem promover, DELETE 204 sem corpo e sem promoção | coberto |
| A5 (C12, C21) | 404 exato (POST, PATCH, DELETE) e 400 em `param` para `abc` e UUID v4 | coberto |
| A6 a A8 (C13 a C20) | corpo exato, `type` x5 com `" 6 "`, 140 caracteres, 14 rejeições, PATCH com troca de principal | coberto |
| A9 (C22) | três 201 com ids distintos, três linhas, zero chaves após excluir; SQL aceita `(type,value)` repetido e o índice `pix_keys_type_value_key` sumiu da lista | coberto |

Sem mocks que escondam comportamento (PGlite migrado, `AppModule` real; só `newId` controlado). Estado verificado no banco, não só na resposta; negativos conferem que nada foi criado ou alterado.

## Achados
### Importante
- **I1: atomicidade da troca de principal não é provada.** A3 e A7 estão marcados `mut`, mas a mutação não rodou (pendência na reconciliação) e nenhum teste força falha no meio da troca. Hoje um serviço que desmarca o antigo e falha ao marcar o novo deixaria a pessoa sem principal sem que algo quebre. Correção: rodar o gate de mutação em `address-service.ts` e `pix-key-service.ts` e, se sobreviverem mutantes na troca, acrescentar teste que injete falha no segundo passo (ex.: `vi.spyOn` no repositório em teste de aplicação) e confira que o principal anterior permanece.
- **I2: limites só rejeitados, nunca aceitos.** Para endereço não há caso positivo em 150 (`street`), 20 (`number`), 100 (`complement`, `district`, `city`) nem `state`/`postalCode` no limite; só o PIX tem o de 140. Um `max` reduzido por engano passaria. Correção: um `it.each` de aceitação nos limites exatos.
- **I3: validação do PATCH de endereço cobre 8 de 31 casos.** Os outros 23 dependem do schema compartilhado, mas nada garante que o PATCH use o mesmo schema do POST. Correção: reutilizar a lista `invalid` do POST (menos os que só valem para o create) no PATCH.

### Nit
- Variáveis `res1..res9` e `expect(res.status)` redundante depois de `expectNotFound`/`expectNoContent` (resíduo de ajuste de lint); simplificar.
- `{}` no PATCH não confere que a linha ficou igual no banco (só o corpo e os principais).
- Ordem de validação não testada: corpo inválido com pessoa inexistente (400 ou 404?). Fixar no plano e testar.
- Estado: `scenarios` vazio e sem `testShas`; `pix-keys.test.ts` em inglês e os HTTP em português (mistura aceita na base).
