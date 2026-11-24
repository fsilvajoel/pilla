# Plano E13-F01: editar os parâmetros padrão (nova vigência e auditoria)

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-40, RF-41, RN-C12, RN-E03 e CA-10, ADR-0004, ADR-0006, ADR-0007, ADR-0008, RN-A03, RFC-004 §3 e §6, RFC-005 (`default_terms`), `docs/plano/E13.md` D5 e D6, `docs/plano/E10-F03/plano.md`, `docs/plano/E13-pendencias-pm.md`.

## Escopo

Entra:
- `PUT /api/v1/settings/default-terms` com corpo `updateDefaultTermsRequest`: `lateFeeBps`, `lateInterestMonthlyBps`, `gracePeriodDays`, `suggestedMonthlyRateBps`, `roundingStepCents`. Estrito; todos obrigatórios (substitui o conjunto inteiro, não é parcial).
- Resposta 200 com `defaultTermsResponse` (o mesmo schema do `GET`).
- Efeito: insere uma linha nova em `default_terms` com `effective_from` = agora (servidor) e `created_by` = ator da sessão (`actor.adminUserId`, E14), e grava uma linha em `core.audit_log` (ação `default_terms.updated`, entidade `default_terms`, `entityId` = id da linha nova, `before` = termos vigentes antes, `after` = termos novos), na mesma transação (ADR-0006).
- Valores iguais aos vigentes: responde 200 com os termos atuais, sem linha nova e sem auditoria (evita linha de histórico vazia).
- Sem nenhuma linha em `default_terms`: 404 `NOT_FOUND` e nada gravado (o seed sempre cria a primeira).
- `findCurrentDefaultTerms` ordena por `effective_from` desc e depois `id` desc (desempate estável).
- RF-41: nada novo de código; a feature prova que o contrato criado depois do `PUT` copia os novos termos (E10-F03) e que o criado antes não muda (CA-10).

Fora: data de vigência futura (D5); histórico de vigências; qualquer mudança em `loans` (ADR-0008, D6); a tela (F03A).

Cartões: `docs/plano/E13.yaml` (E13-T01 testes de schema, E13-T07 testes HTTP, E13-T02 implementação).

## Contrato

- `packages/schemas/src/api/lending/update-default-terms.ts`: `updateDefaultTermsRequest = z.strictObject({lateFeeBps: bpsSchema.max(10000), lateInterestMonthlyBps: bpsSchema.max(10000), gracePeriodDays: int 0..365, suggestedMonthlyRateBps: bpsSchema.max(10000), roundingStepCents: positiveCentsSchema.max(100000)})`.
- Rota: `PUT /api/v1/settings/default-terms` → 200 `DefaultTermsResponse`; 400 `VALIDATION_FAILED` (problem+json, RFC-004 §6, campo apontado); 404 `NOT_FOUND`.
- Serviço: `LoansService.updateDefaultTerms(request, actor): Promise<DefaultTermsResponse>`.
- Acesso só ADMIN (ADR-0007, D9).

## Arquivos de produção

`apps/api/src/lending/application/loans-service.ts` (método `updateDefaultTerms`) é compartilhado com todas as features de lending e não entra em `sources` (a cobertura de 100% por arquivo não cabe num arquivo de 600 linhas); o método é provado pelos testes HTTP C1 a C20.

| Arquivo | Domínio | Teste | Motivo |
|---|---|---|---|
| `packages/schemas/src/api/lending/update-default-terms.ts` | sim | tdd | - |
| `apps/api/src/lending/http/default-terms.controller.ts` | não | tdd | - |
| `apps/api/src/lending/infra/default-terms-repository.ts` | não | tdd | - |

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| `lateFeeBps` | inteiro (centésimo de %) | 0 | 10000 (100%) | -1, 1.5, "200", 10001, ausente | 400 `VALIDATION_FAILED` no campo | RF-40, `bpsSchema`; teto aprovado (pendência E13-F01, 21/11) |
| `lateInterestMonthlyBps` | inteiro | 0 | 10000 | -1, 1.5, 10001, ausente | idem | idem |
| `gracePeriodDays` | inteiro | 0 | 365 | -1, 2.5, 366, ausente | idem | RF-40; teto aprovado |
| `suggestedMonthlyRateBps` | inteiro | 0 | 10000 | -1, 1.5, 10001, ausente | idem | RF-40; teto aprovado |
| `roundingStepCents` | inteiro | 1 | 100000 (R$ 1.000) | 0, -500, 500.5, 100001, ausente | idem | RN-C12, `positiveCentsSchema`; teto aprovado |
| chaves do corpo | só as cinco | | | qualquer outra chave | idem | `strictObject` |

Os tetos são limites de sanidade aprovados pelo Joel em 21/11 (`pendencias-pm.md`, E13-F01); mudar a resposta altera só o schema e C14 a C18.

## Riscos
- Dois `PUT` simultâneos inserem duas linhas; vale a de maior `effective_from` (desempate por `id`). Aceito: um único ADMIN no MVP (C4 cobre dois seguidos).
- Auditoria que falha deixaria vigência sem rastro: C9 prova o rollback.
- `created_by` herdado do vigente era a regra provisória antes do login (21/11); com a E14 o ator é o da sessão (`default-terms-actor.http.test.ts`).

## Dependências
E10-T06 (`GET /settings/default-terms` e cópia na criação), E10 `loans` com cópia dos termos (ADR-0008), `core/public/audit`, E14 (ator da sessão). Destrava F03A.

## Critérios de aceite

### A1: PUT válido devolve os termos novos
- entrada: corpo com os cinco campos válidos, ex.: `{lateFeeBps: 300, lateInterestMonthlyBps: 150, gracePeriodDays: 5, suggestedMonthlyRateBps: 700, roundingStepCents: 1000}`, diferente do vigente
- domínio: cinco campos da tabela, dentro dos limites
- saída: 200 com exatamente as cinco chaves do `defaultTermsResponse` e os valores enviados
- erro: nenhum
- fonte: RF-40; RFC-004 §3
- camada: unit

### A2: nova vigência é linha nova
- entrada: A1 sobre uma base com uma linha em `default_terms`
- domínio: idem A1
- saída: 2 linhas; a primeira inalterada (valores e `effective_from`); a segunda com os valores novos, `effective_from` = instante do servidor e `created_by` = admin da sessão
- erro: nenhum
- fonte: ADR-0006; RFC-005; D5
- camada: unit

### A3: o GET seguinte devolve os valores novos
- entrada: A1 e depois `GET /settings/default-terms`
- domínio: idem A1
- saída: o `GET` devolve os cinco valores do `PUT`
- erro: nenhum
- fonte: RF-40; RFC-005 (vigente = maior `effective_from`)
- camada: unit

### A4: dois PUT seguidos, o último vale
- entrada: dois `PUT` válidos e distintos em sequência
- domínio: idem A1
- saída: 3 linhas; o `GET` devolve o segundo
- erro: nenhum
- fonte: ADR-0006; D5
- camada: unit

### A5: auditoria na mesma transação
- entrada: A1; e um segundo cenário com a inserção na `audit_log` forçada a falhar
- domínio: idem A1
- saída: uma linha `default_terms.updated` por mudança, com `entityId` = id da linha nova, `before` = termos antes e `after` = termos novos, ator ADMIN; com a auditoria falhando, a linha nova de `default_terms` não existe (rollback)
- erro: a falha da auditoria propaga erro e não grava nada
- fonte: ADR-0006; RN-A03
- camada: unit

### A6: contrato criado antes do PUT não muda
- entrada: contrato criado (DRAFT) com os termos vigentes; depois um `PUT` com multa, mora, carência e passo diferentes
- domínio: idem A1
- saída: o contrato lido depois do `PUT` mantém multa, mora, carência e passo originais; a linha em `loans` não foi alterada
- erro: nenhum
- fonte: RN-C12; ADR-0008; CA-10; D6
- camada: unit

### A7: contrato criado depois do PUT traz os novos termos
- entrada: `PUT` e depois criação de contrato pré-preenchida com o `GET`
- domínio: idem A1
- saída: o contrato carrega multa, mora, carência e passo novos (inclui o passo de arredondamento)
- erro: nenhum
- fonte: RF-41; RN-E03; ADR-0008
- camada: unit

### A8: corpo fora do domínio
- entrada: um campo por vez fora da tabela (ausente, -1, 1.5, "200", acima do teto, `roundingStepCents` 0) e uma chave desconhecida
- domínio: tabela acima
- saída: nenhuma linha gravada, nem em `default_terms` nem em `audit_log`
- erro: 400 `VALIDATION_FAILED` apontando o campo; no schema, `safeParse` falha
- fonte: RFC-004 §6; ADR-0004; `strictObject`
- camada: unit, mut

### A9: PUT igual ao vigente
- entrada: corpo com os mesmos cinco valores do vigente
- domínio: idem A1
- saída: 200 com os termos atuais; nenhuma linha nova; nenhuma auditoria
- erro: nenhum
- fonte: decisão desta feature (evita histórico vazio)
- camada: unit

### A10: sem termos cadastrados
- entrada: `PUT` válido com a tabela `default_terms` vazia
- domínio: idem A1
- saída: nada gravado
- erro: 404 `NOT_FOUND`
- fonte: RFC-004 §6; comportamento do `GET`
- camada: unit

## Cenários
- C1 (A1, unit): `PUT` válido responde 200 com os cinco valores novos no schema `defaultTermsResponse`.
- C2 (A2, unit): segunda linha criada; a primeira intacta.
- C3 (A3, unit): `GET` depois devolve os valores novos.
- C4 (A4, unit): dois `PUT` deixam três linhas e o último vigente.
- C5 (A1, unit): a resposta tem exatamente as cinco chaves.
- C6 (A1, unit): carência 0 é aceita.
- C7 (A5, unit): uma linha `default_terms.updated` por mudança.
- C8 (A5, unit): `before` e `after` corretos.
- C9 (A5, unit): auditoria que falha desfaz a linha nova.
- C10 (A6, unit): contrato criado antes mantém multa, mora, carência e passo.
- C11 (A6, unit): a linha do contrato em `loans` não é tocada.
- C12 (A7, unit): contrato criado depois, pré-preenchido do `GET`, traz os novos valores.
- C13 (A7, unit): o passo de arredondamento é copiado dos termos novos.
- C14 (A8, unit): campo ausente dá 400 nomeando o campo e nada é gravado.
- C15 (A8, unit): valor negativo dá 400 no campo.
- C16 (A8, unit): chave desconhecida e valores acima dos tetos dão 400 em cada campo.
- C17 (A8, unit): `roundingStepCents` 0 e acima de 100000 rejeitados no schema.
- C18 (A8, unit): chave desconhecida rejeitada no schema (strict).
- C19 (A9, unit): `PUT` igual ao vigente responde 200 sem linha nova e sem auditoria.
- C20 (A10, unit): sem nenhuma linha de termos responde 404 `NOT_FOUND` sem gravar.
- C21 (A8, unit): não inteiro (1.5) e texto numérico ("200") rejeitados no schema.
- C22 (A8, unit): limites exatos aceitos (10000, 365, 100000) e limite + 1 rejeitado.

## Arquivos de teste previstos
- `packages/schemas/src/api/lending/update-default-terms.test.ts` (pacote `@pilla/schemas`; camada unit; C14 a C18, C21, C22)
- `apps/api/src/lending/http/default-terms-update.http.test.ts` (pacote `@pilla/api`; PGlite; camada unit; C1 a C13, C19, C20)

## Pendências
- nenhuma aberta. Tetos dos campos aprovados em 21/11 (`pendencias-pm.md`, E13-F01). `created_by` herdado (decisão de 21/11) foi superado pelo ator da sessão da E14.
