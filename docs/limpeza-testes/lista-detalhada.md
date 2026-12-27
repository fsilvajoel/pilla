# Lista detalhada de remoção de testes (por lote)

> Gerada em 26/12/2026 por leitura de cada arquivo de teste. Cada lote traz veredito por arquivo (KEEP/TRIM/REMOVE), casos exatos a remover, cobertura afetada e dúvidas. Nada foi apagado ainda.

---

# Lote 1 — apps/api/src/access (autenticação, sessão, papéis)

Totais: arquivos 21 (KEEP 1 / TRIM 18 / REMOVE 2); casos 266 → remover 79 (30%)

(Contagem de casos = a de lote-1.txt; `it.each` conta como um caso. Números de linha entre parênteses desambiguam `it` com nome repetido.)

Princípio adotado: o que é segurança (sessão, papéis, isolamento do portal, rate limit, IP do cliente, redação de CPF/senha) e integridade (CHECK/FK/unique, rollback, concorrência) fica. Sai a duplicata entre camadas (service ↔ http ↔ repositório ↔ schemas zod), o que testa lista de colunas/DDL de índice, e o que existe só por cobertura.

## Arquivos

### apps/api/src/access/domain/admin-user.test.ts — REMOVE — casos 12, remover 12
Motivo: `domain/admin-user.ts` (`normalizeUsername`, `validateUsername`, `validatePassword`) é **código morto em produção** (grep: nenhum uso fora do próprio arquivo; o service faz `input.username.trim()` e a validação real é o zod `createAdminUserRequest`/`resetPasswordRequest`, já testado em `packages/schemas/src/api/api.test.ts` e, nas fronteiras 6/200, em `application/seed-admin.test.ts` e `admin-users.http.test.ts` "VALIDATION_FAILED: senha com 5 caracteres"). Também afirma texto literal de mensagem de erro.
Remover: arquivo inteiro.
Cobertura: sem o teste, `domain/admin-user.ts` fica a 0%. Apagar também o arquivo de produção (morto), não excluir da cobertura.

### apps/api/src/access/http/auth.controller.test.ts — REMOVE — casos 2, remover 2
Motivo: chama o controller direto com `{} as Database` e `setHeader` mock; testa ramos "sem cookie" que o guard global já barra antes (inalcançáveis por HTTP com auth ligada). Foi criado só para cobertura (commit ec7f3d2 "cover CLIENT session and controller no-cookie paths").
Remover: arquivo inteiro ("logout still expires the cookie and does not touch the database", "me gives UNAUTHENTICATED").
Cobertura: `auth.controller.ts` perde o ramo `logout` sem cookie (não coberto em outro lugar, nem com auth desligada) e possivelmente o ramo `token === undefined` de `me` (auth-disabled.http cobre com auth desligada — confirmar). Opções: remover o ramo defensivo no controller (o guard garante o cookie) ou aceitar 1–2 branches e baixar o limiar. Dúvida: só remover junto com a decisão sobre esse código.

### apps/api/src/access/domain/session-token.test.ts — KEEP — casos 5, remover 0
Motivo: segurança (token de 32 bytes, id = SHA-256 com vetor conhecido). Casos baratos; os 2 "diferentes" ("C12: two calls give different values", "C13: different values give different ids") são quase triviais, mas protegem a regra de entropia/derivação. Conservador.

### apps/api/src/access/domain/password.test.ts — TRIM — casos 7, remover 2
Motivo: mantém parâmetros argon2id (C5), verify true/false, hash malformado, dummy sempre false. Saem: teste de biblioteca e teste de tempo (frágil, flaky em VM com 4 CPUs).
Remover:
- "C10: runs a real verify (takes a comparable time to verifyPassword)" (assert de tempo `> 0.25×`)
- "C6: two hashes of the same password have different salts" (comportamento do argon2)
Cobertura: nada fica descoberto (`verifyAgainstDummy` segue coberto por C10 "always false" e pelo login desconhecido).

### apps/api/src/access/application/sessions.test.ts — TRIM — casos 18, remover 1
Motivo: núcleo de segurança de sessão (idle 2 h, teto 12 h, admin inativo, touch 1/min, CLIENT). Fica inteiro; as duplicatas foram removidas nas camadas HTTP (ver auth.http e guard), não aqui.
Remover:
- "does nothing for an unknown token" (DELETE por id inexistente; trivial)

### apps/api/src/access/application/seed-admin.test.ts — TRIM — casos 10, remover 2
Motivo: usado pelo seed de produção; contém a regressão do commit 75d2f24 (mínimo 6 caracteres) — fica ("accepts a password of exactly 6 and exactly 200 characters (A3, C5)"). Saem casos redundantes.
Remover:
- "does not change an existing admin when the new password is rejected (A3, C6)" (a validação vem antes de qualquer escrita; "rejects a password of 5 or 201 characters and writes nothing" já cobre)
- "leaves the other admins untouched on a reset (A2, C4)" (ON CONFLICT por username; marginal)
Dúvida: o segundo toca dados de conta; se preferir conservador, mantenha.

### apps/api/src/access/application/admin-users.service.test.ts — TRIM — casos 22, remover 6
Motivo: regras repetidas no http (`admin-users.http.test.ts`). Aqui ficam as regras de negócio: hash argon2id, concorrência RN-A13, não alterar em conflito, última conta ativa, sessões encerradas. Saem as repetições por rota (NOT_FOUND/VERSION_CONFLICT no reset/activate/deactivate, que o http cobre rota a rota) e a exposição de senha/hash (fica no http, onde é a resposta real).
Remover:
- "não expõe senha nem hash no resultado (RN-A08)"
- "não expõe a senha antiga nem a nova no resultado (RN-A08)"
- "recusa administrador não encontrado" (linha 127, redefinição)
- "recusa versão conflitante" (linha 137, redefinição)
- "recusa administrador não encontrado" (linha 152, ativação)
- "recusa versão conflitante" (linha 196, desativação)
Cobertura: os ramos NOT_FOUND/VERSION_CONFLICT de reset/activate/deactivate continuam cobertos pelo http ("ADMIN_NOT_FOUND…"/"VERSION_CONFLICT…" por rota).

### apps/api/src/access/http/admin-users.http.test.ts — TRIM — casos 30, remover 5
Motivo: mantém status/códigos por rota, isolamento (`it.each` de 6 rotas: CLIENT/anônimo recusados — segurança), últimas contas, sessões, "altera somente a conta pedida". Sai o que o service/repositório e outro `it` do mesmo arquivo já provam.
Remover:
- "RF-82: filtra por ativo" (o `it.each` de filtro por ativo, linha 139, cobre; e o repositório também)
- "RF-83: lista vazia quando não há resultados"
- "RN-A07: trim do login antes de gravar" (service tem "trim do login antes de gravar (RN-A07)")
- "RN-A07: recusa login duplicado com espaços externos" (service tem o equivalente)
- "RN-A08: não expõe senha nem hash na resposta" (create; "RF-81: não expõe senha nem hash na resposta (RN-A08)" e "RF-85" já checam o formato)
Dúvida: o `it.each` da linha 139 deve ser confirmado como o de filtro por ativo antes de remover "RF-82: filtra por ativo".

### apps/api/src/access/infra/admin-user-repository.test.ts — TRIM — casos 14, remover 11
Motivo: todos os métodos do repositório já são exercidos por service + http (list/search/active, findById, insert, updateUsername, setActive com versão). Ficam 3 casos que testam o SQL de forma isolada e de que as regras RN-A07/RN-A12 dependem.
Remover:
- "lista todos os administradores (RF-80)"
- "não expõe senha nem hash na listagem (RN-A08)"
- "busca por login case-insensitive (RF-82)"
- "filtra por ativo (RF-82)"
- "retorna lista vazia quando não há resultados (RF-83)"
- "busca por id sem expor senha nem hash"
- "insere e busca um novo administrador"
- "atualiza o login com controle de versão"
- "não atualiza com versão conflitante"
- "ativa e desativa com controle de versão"
- "não desativa com versão conflitante"
Ficam: "busca por login parcial case-insensitive (RF-82)", "conta ativos excluindo um id (RN-A12)", "verifica unicidade de login case-insensitive excluindo o próprio id (RN-A07)".
Cobertura: ramos `params.search` vazio, `active` indefinido e `excludeId` nulo são cobertos por `list({})` do http e pelo create; conferir com `vitest --coverage` no arquivo `admin-user-repository.ts` depois de remover.

### apps/api/src/access/http/admin-session.guard.test.ts — TRIM — casos 14, remover 4
Motivo: guard global é segurança central; fica C1–C6 (sem cookie, desconhecido, idle, expirada, CLIENT 403, ADMIN passa, ator com ip). Saem as repetições do próprio guard e do `auth.http`.
Remover:
- "C7: POST /api/v1/auth/admin/login answers without a cookie" (todo login do auth.http já faz isso)
- "C8: POST /api/v1/auth/admin/logout without a cookie gives 401" (auth.http "C18: without a cookie it gives 401 UNAUTHENTICATED under the global guard")
- "C8: GET /api/v1/auth/me without a cookie gives 401" (mesmo guard que C1)
- "C8: GET /api/v1/auth/me with a CLIENT session gives 403" (igual a C4 em outra rota)
Dúvida: "C7: the OpenAPI route answers without a cookie" e "C7: GET /api/v1/health answers…" são wiring de rota pública (health tem teste próprio); mantive por serem proteção contra trancar healthcheck/docs por engano.

### apps/api/src/access/http/auth.http.test.ts — TRIM — casos 21, remover 5
Motivo: núcleo do login (cookie, hash SHA-256 no banco, 401 idêntico, rate limit, logout). Sessão idle/expirada/touch já são provados em `application/sessions.test.ts` (C13/C14/C16) e no guard (C3).
Remover:
- "C12: no cookie gives 401 UNAUTHENTICATED" (guard C1)
- "C12: an unknown token gives 401" (guard C2)
- "C13: a session idle for more than 2 h gives 401 and its row is deleted" (sessions.test C13 + guard C3)
- "C14: a session past expires_at gives 401 and its row is deleted" (sessions.test C14 + guard C3)
- "C16: last_seen_at moves forward only when older than 1 minute" (sessions.test C16, 2 casos)
Ficam C15 (admin inativado) e todos de login/limite/logout.

### apps/api/src/access/http/auth-disabled.http.test.ts — TRIM — casos 5, remover 1
Motivo: protege contra bypass de autenticação por `PILLA_AUTH_ENFORCED`; fica.
Remover:
- "ligado explícito: sem sessão dá 401" (igual a "ligado (padrão): sem sessão dá 401" e aos 401 do guard)
Dúvida: "desligado e sem admin ativo: falha com mensagem clara" afirma texto literal (`db:seed-admin`) — frágil, mas é a única prova desse erro; mantido.

### apps/api/src/access/http/client-ip.test.ts — TRIM — casos 14, remover 2
Motivo: segurança (rate limit por IP não pode ser forjado); contém a regressão do commit 4bb6975 (CF-Connecting-IP). Fica quase tudo.
Remover:
- "accepts an IPv6 client" (formato; já cobertos pelos `it.each` com `::1`/`fd00::4`/`2001:db8::4`)
- "without a connection address gives 0.0.0.0" (o segundo, linha 75; o da linha 37 cobre o mesmo ramo — `socket` sem endereço)
Opcional (não contei): reduzir linhas dos `it.each` redundantes (ex.: `"::ffff:10.1.2.3"` e `"172.18.0.4"` na lista de redes internas).

### apps/api/src/access/http/portal-access.http.test.ts — TRIM — casos 23, remover 2
Motivo: segurança + auditoria + transação (C1–C10), inclui a regressão d087b02 ("C5: disabling a person with no CPF but access already on…") e rollback C7 — ficam.
Remover:
- "C6: a personId that is not a uuid gives 400" (idSchema/zod; testado em schemas e em outros módulos)
- "C9: an unknown person gives 404 and nothing is written by a read" (GET não escreve; 404 já em C4)
Dúvida: o `it.each` da linha 262 (3 entradas inválidas) duplica `packages/schemas/src/access/portal-access.test.ts`; mantido porque prova que a rota devolve 400 sem escrever.

### apps/api/src/access/http/portal-guard.http.test.ts — TRIM — casos 14, remover 3
Motivo: isolamento do portal (cookie, idle 10 min, teto 40 min, acesso desligado, sessão ADMIN sob nome do cookie do portal) — fica.
Remover:
- "C15: finds the cookie among others" (parser de cookie)
- "C16: last_seen_at never goes past expires_at" (passa trivialmente: 9 min < 10 min; `touch` grava `at` direto)
- "C21: sessions of other people stay untouched" (`touch` é por id)
Cobertura: parser de cookie (`portal-cookie.ts`) segue coberto pelos demais casos; se for reduzir linhas do `it.each` de cookies ("pilla_portal=", "+"×43) conferir ramos do regex.

### apps/api/src/access/http/portal-session.http.test.ts — TRIM — casos 20, remover 4
Motivo: entrada do portal por CPF — cookie, hash no banco, resposta genérica anti-enumeração, mesmas queries, CPF nunca em claro, 10/11ª tentativa — tudo fica.
Remover:
- "C8: two entries make two different tokens and two sessions" (aleatoriedade já em session-token.test)
- "C14: an unknown token also gives 204"
- "C14: a junk cookie also gives 204 and deletes nothing" (variantes do mesmo DELETE idempotente; "without a cookie" cobre o ramo)
- "C3: a blocked attempt does not look the person up (no session even for a valid CPF)" (o caso C1 já exige que o 11º não crie sessão)
Dúvida: `it.each` C12 (5 CPFs inválidos, linha 274) duplica zod (`portal-session.test.ts` em schemas); poderia cair para 1–2 linhas, mas guardam o registro NOT_FOUND/log; não contei. "C10: …run the same queries in the same order" é frágil a mudança de query, mas protege timing/enumeração — mantido.

### apps/api/src/access/application/portal-rate-limit.test.ts — TRIM — casos 12, remover 3
Motivo: rate limit é segurança; limites 9/10, janela exata de 60 s, Retry-After, RATE_LIMITED não conta e as 40 tentativas paralelas (advisory lock) ficam.
Remover:
- "C1: the policy is 10 attempts in 60 seconds" (testa constante)
- "C1: an IP with no attempts is admitted" (todo caso feliz já passa por aqui)
- "C2: another IP is not affected by a blocked one" (http "C2: another IP is not affected…")

### apps/api/src/access/infra/access-logs.test.ts — TRIM — casos 6, remover 5
Motivo: dos testes de contrato de tabela, só o CHECK de `result` é integridade; o resto é lista de colunas/DDL (duplica o schema Drizzle e a migração, frágil) ou comportamento do tipo `inet` do Postgres.
Remover:
- "has exactly the columns of RFC-005 §7"
- "fills at and keeps the ip"
- "accepts result %s" (it.each)
- "refuses an invalid ip"
- "has the indexes of RFC-005 §7"
Fica: "refuses an unknown result".
Cobertura: `infra/schema.ts` é excluído; sem efeito.

### apps/api/src/access/infra/admin-users.test.ts — TRIM — casos 4, remover 3
Remover:
- "has exactly the columns of RFC-005 §7"
- "starts active, at version 1, never logged in" (defaults)
- "has the indexes of RFC-005 §7"
Fica: "refuses a repeated username" (unique).
Dúvida: o índice único `lower(username)` (RN-A07) só é provado pelos testes do service/http com caixa diferente ("recusa login duplicado com diferença de caixa (RN-A07)") — a checagem do service é em código de aplicação, não o índice. Se quiser provar o índice, trocar o caso mantido por um com caixa diferente em vez de manter o "has the indexes".

### apps/api/src/access/infra/portal-access.test.ts — TRIM — casos 7, remover 3
Remover:
- "has exactly the columns of RFC-005 §7"
- "stores an enabled access at version 1"
- "has the indexes of RFC-005 §7"
Ficam: CHECK de enabled_at/enabled_by (it.each), unique por pessoa, FK de admin, acesso desligado sem campos.

### apps/api/src/access/infra/sessions.test.ts — TRIM — casos 6, remover 3
Remover:
- "has exactly the columns of RFC-005 §7"
- "stores an ADMIN session with created_at and last_seen_at filled"
- "has the indexes of RFC-005 §7"
Ficam: sessão CLIENT, CHECK de coerência papel/dono (it.each), FK de admin.

## Observações do lote

1. **Código morto:** `domain/admin-user.ts` não tem uso de produção. Remover o teste e o arquivo juntos; é o único caso do lote em que a cobertura 100% *obriga* apagar produção.
2. **Cobertura:** `auth.controller.test.ts` é a única remoção que pode deixar ramos descobertos (logout/me sem cookie). Decisão a tomar: tirar o ramo defensivo do controller ou aceitar. As demais remoções não deixam arquivo de produção descoberto (conferir `admin-user-repository.ts` e `portal-cookie.ts` com `--coverage` depois).
3. **Duplicação em 3 camadas** no PRD-002 (admin-users): service ↔ http ↔ repositório. Entrou em 16/12 (commit 8dc25dd) e já saiu escrito em lote. Fiquei com regras no service, status/isolamento no http e só 3 casos no repositório.
4. **Sessão admin:** idle/teto/touch estavam em `sessions.test`, `auth.http` e `admin-session.guard`; ficam em `sessions.test` (regra) e guard (efeito HTTP).
5. **Testes de contrato de tabela** (`has exactly the columns…`, `has the indexes…`) são os mais frágeis do lote (12 casos nas 4 tabelas); manter só CHECK/FK/unique. `db/conventions.test.ts` já cobre convenções gerais (bigint, timestamptz).
6. **Segurança preservada (não mexer):** client-ip (4bb6975), rate limit com tentativas paralelas, isolamento portal/admin (sessão ADMIN sob cookie do portal, 403 para CLIENT em `/admin-users`), anti-enumeração do portal, redação de CPF/senha/hash, rollback de auditoria em portal-access, regressões 75d2f24 e d087b02.
7. **Frágeis mantidos por dúvida:** teste de tempo do `verifyAgainstDummy` (removido), "mesmas queries na mesma ordem" do portal (mantido), mensagem `db:seed-admin` no auth-disabled (mantido).
8. Os totais acima não contam linhas de `it.each` que poderiam ser enxugadas (cookies do portal-guard, CPFs inválidos do portal-session, listas do client-ip, validação do portal-access); ganho adicional estimado de ~8 execuções.

---

# Lote 2 — apps/api/src: app.*, core (domain/http/infra/public), db, demo, log
Totais: arquivos 26 (KEEP 4 / TRIM 14 / REMOVE 8); casos 152 → remover 70 (46%)
(contagem por `it`/`it.each` declarado, como na lista do lote; `it.each` conta 1.)

## Achados principais
1. **`log/redact.ts` é código morto**: nenhum arquivo de produção importa `redact` (grep em apps/ e packages/). Os 2 arquivos de teste (10 casos) só testam código sem uso. O `redact-prototype` é um commit `fix:` de um defeito num helper que nunca foi ligado ao logger. (Trava 4.7 do docs/travas.md "logger com redação automática" nunca foi implementada.)
2. **`core.attachments` é tabela sem uso**: só o `schema.ts`, a migração 0002 e testes a tocam; nenhum código de produção lê ou grava. `attachments.test.ts` (6 casos) testa constraints de uma tabela de andaime.
3. **Cobertura 100% empurrou testes de mock/ramo defensivo** (`configure-app.test.ts`, "avisa no log", `outbox-error-paths`, `fetchClient`/erros do seed-demo). Remover esses testes derruba ramos específicos; a saída honesta é simplificar o código de produção (lista em "Dependência de cobertura").
4. Há 3 camadas provando o mesmo 404/problem+json/health: `problem-details.filter.test`, `health.controller.test` e `app.test`, mais `openapi.test` (documento só descreve `/health`, nada o consome) e a rota é exercitada também por `admin-session.guard.test` C7 e `app.auth.test`.

## Arquivos

### apps/api/src/app.auth.test.ts — TRIM — casos 3, remover 1
Motivo: o teste exaustivo "every route outside the public list gives 401" (lê os metadados do Nest, exige 401 em toda rota não pública e não-401 nas públicas) é o melhor teste de segurança do lote: KEEP. O `it.each(ROUTES)` "C11: GET %s without a cookie..." (people, loans) é subconjunto dele.
Remover:
- "C11: GET %s without a cookie gives 401 UNAUTHENTICATED"
Mantém: "C12: GET %s gives 200 after logging in" (login real + cookie + controllers reais atrás do guard; o guard.test usa só uma probe) e o exaustivo.
Cobertura: nenhuma perda (o exaustivo cobre as mesmas linhas). Este arquivo também cobre `AppModule.onApplicationShutdown` (app.close()).

### apps/api/src/app.test.ts — TRIM — casos 6, remover 5
Motivo: só "C26: escuta em 127.0.0.1..." (bootstrap real, NestFactory + createDatabase real, health 200) tem valor próprio como smoke de subida. O resto duplica:
Remover:
- "C24: serve /api/v1/health, recusa fora do prefixo e fecha o banco uma vez" — health ok = health.controller C22; 404 fora do prefixo = problem-details C17/C18; "close chamado 1x" é teste de mock (vi.fn); o shutdown real já roda em app.auth.test.
- "C25: sobe e fecha com DATABASE_URL válida, sem Postgres no ar" — health degraded = health.controller C23; a factory `createDatabase` já roda em C26.
- "createDatabase › C25: devolve db e fecha o pool" — `typeof handle.db.execute === "function"` é fiação; `createDatabase` é coberto por C26 (afterEach fecha o app → pool.end).
- "bootstrap › avisa no log quando a autenticação está desligada" — spy em `Logger.warn` com texto literal (teste de mock). A trava real (recusar `PILLA_AUTH_ENFORCED=false` em produção) fica em env.test.
- "bootstrap › C27: rejeita ambiente inválido com as mensagens de env" — repete as mensagens de env.test; bootstrap só chama `readApiEnv`.
Cobertura: `main.ts` perde 1 ramo (o `if (apiEnv.authEnforced === false) warn`). Opções: aceitar, ou cobrir por outro teste sem spy, ou tirar o aviso.

### apps/api/src/core/domain/search-results.test.ts — KEEP — casos 4, remover 0
Motivo: lógica pura de busca (`cpfFromQuery`: máscara, 10/12 dígitos, "ana 5299..." não é CPF; `rankHits`: exato > pessoa > contrato, corte no máximo, ordem estável). O http A4 cobre só parte (exato vs nome, corte em 8); a ordem pessoa-antes-de-contrato e o `max` custom só aparecem aqui.
Dúvida: "puts exact first..." e "cuts at the maximum" têm sobreposição parcial com search.http A4; mantidos por serem baratos e sem I/O.

### apps/api/src/core/http/actor.test.ts — TRIM — casos 8, remover 7
Motivo: dois blocos. (a) "actor ip through the real guard" (C9, C10): o IP via X-Forwarded-For/conexão já é provado em `access/http/client-ip.test.ts` (unit) e `admin-session.guard.test` C6 (`@OptionalActor` recebe {ADMIN, adminUserId, ip}). (b) "createTestApp actor option": testa o helper de teste (`test-app.ts`/`TEST_ADMIN_ACTOR`), não código de produção.
Remover:
- "C9: from 127.0.0.1 the actor ip is the first X-Forwarded-For address"
- "C10: without X-Forwarded-For the actor ip is the connection address"
- "C13: without the option the controller receives TEST_ADMIN_ACTOR, with no cookie"
- "C13: TEST_ADMIN_ACTOR is an ADMIN with a fixed uuid" (constante + regex)
- "C13: with {actor: null} the controller sees no actor"
- "DEC-E14-02: @CurrentActor() (required) hands over the actor when present" (todo controller real já recebe o ator)
- "C13: a given actor reaches the controller as is"
Mantém: "DEC-E14-02: @CurrentActor() (required) answers 401 UNAUTHENTICATED when there is no actor" — única prova do ramo `throw` em `actor.ts`; com o guard real nenhuma rota chega sem ator.
Cobertura: `actor.ts` continua 100% (OptionalActor por guard.test C6; CurrentActor ok pelos controllers; throw pelo caso mantido). Ao remover, apagar o `ProbeController`/bloco com AppModule.

### apps/api/src/core/http/configure-app.test.ts — REMOVE — casos 3, remover 3
Motivo: usa `fakeApp` com `vi.fn()` e verifica que `setGlobalPrefix`/`useGlobalFilters`/`use` foram chamados (teste de mock); o commit que o criou diz "cover defensive branches ... to restore 100% coverage". O comportamento real (prefixo /api/v1, filtro problem+json, 404 fora do prefixo) é provado por todos os testes http.
Cobertura: `configure-app.ts` perde 2 ramos (instância que não é função; função sem `set`). Sugestão: simplificar o código (usar o tipo do Express/`NestExpressApplication` e chamar `app.set("etag", false)` sem os guards de tipo) em vez de manter os mocks.
Dúvida: nenhum teste real afirma "sem ETag". Se importar, um caso http (`res.headers.etag` indefinido) substitui o caso "função com set".

### apps/api/src/core/http/env.test.ts — TRIM — casos 16, remover 2
Motivo: config de produção (porta, host 0.0.0.0 em container, DATABASE_URL gerenciada com `?sslmode=require`, senha nunca na mensagem, recusa de `PILLA_AUTH_ENFORCED=false` com `APP_ENV=production`) é segurança/subida: KEEP. Redundâncias:
Remover:
- "C4: aceita todo inteiro da faixa e rejeita os de fora" (property test) — faixa já provada por C1 (1024, 65535) e C2 (1023, 65536, 0, -1…).
- "C5: aceita e devolve %s igual" — o C1 já checa `databaseUrl` devolvida e o C5 do SSL preserva a URL sem alterar.
Dúvida: as mensagens são comparadas literalmente (frágil a edição de texto), mas o texto é o contrato de erro de subida; mantido.

### apps/api/src/core/http/health.controller.test.ts — TRIM — casos 3, remover 1
Remover:
- "C18: %s %s responde 404 NOT_FOUND" (get /health, post /api/v1/health) — mesmo corpo/asserção de problem-details "C17, C18" (que mantém 404 fora do prefixo e método errado).
Mantém C22 (contrato do healthcheck de deploy, valida com `healthResponseSchema`) e C23 (banco caído → 200 degraded sem vazar erro; único teste do ramo `catch`).
Cobertura: nenhuma perda.

### apps/api/src/core/http/openapi.test.ts — REMOVE — casos 3, remover 3
Motivo: valida que o documento é igual ao literal do próprio `buildOpenApiDocument` (`toMatchObject` do mesmo objeto), que `schemas.HealthResponse` é igual a `z.toJSONSchema(healthResponseSchema)` (testa a biblioteca contra ela mesma) e que a rota devolve o mesmo documento. O documento só descreve `/health`; nada no repo consome `/openapi.json` (web e CI não usam). É andaime da fase de contrato (E2).
Cobertura: `openapi.ts` continua coberto por `admin-session.guard.test` "C7: the OpenAPI route answers without a cookie" e por `app.auth.test` (que chama a rota pública). 
Dúvida/ação: avaliar apagar `openapi.ts`+rota (e a linha em PUBLIC_ROUTES do app.auth.test e o C7 do guard.test) se ninguém usa o OpenAPI.

### apps/api/src/core/http/problem-details.filter.test.ts — TRIM — casos 11, remover 6
Motivo: o valor está no formato problem+json (RFC 9457) que o web consome, no 500 que não vaza mensagem/stack e no 404 fora do prefixo. O resto repete `zod-validation.pipe.test` por HTTP ou testa zod.
Remover:
- "C12: deixa o corpo válido passar" (framework)
- "C15: devolve um item com o campo age quando a idade passa do limite" (= pipe.test C10 age 151)
- "C14: recusa ?limit=%s" (8 linhas de regex/zod; só testa o `querySchema` do fixture)
- "C14: aceita ?limit=%s"
- "C20: nunca devolve a mensagem lançada" (property test fast-check por HTTP; C19 já prova com mensagem distintiva "segredo-123" que não vaza)
- "C21: leva os errors informados no corpo" (já coberto por C13, que sai do ProblemException do pipe)
Mantém: C13 (400 + errors + content-type), C16 (JSON malformado → 400 sem errors; ramo 400 do filtro), "C17, C18" (404; as 3 linhas cobrem 2 caminhos, a linha `post /api/v1/fixtures/list` é redundante, opcional), C19 (500 sem vazar, loga só o nome da classe), C21 (409 do catálogo).
Cobertura: ramos 429 e `successorLoanId` do filtro já têm testes em access/*.http.test e payments/*.http.test. Rota `list`/`querySchema` do fixture ficam sem uso: apagar.

### apps/api/src/core/http/search-messages.test.ts — REMOVE — casos 2, remover 2
Motivo: testa texto/rótulo ("CPF final 725", "Ana Souza · Quitado", "—"). Os mesmos textos são afirmados por search.http A2/A3/A6.
Cobertura: `search-messages.ts` perde os ramos `personName ?? "—"` e `LOAN_STATUS_LABELS.get(status) ?? status` (fallbacks defensivos; o status vem do banco e sempre está no mapa). Sugestão: simplificar o código.

### apps/api/src/core/http/search.http.test.ts — KEEP — casos 8, remover 0
Motivo: integração real (Nest + PGlite + guard ADMIN): busca sem acento/caixa, CPF com/sem máscara sem nunca devolver o CPF inteiro (privacidade), número de contrato com nome e status, ordem exato>pessoa>contrato com corte em 8, validação de `q` e 401 sem sessão, pessoa sem CPF (importadas), `%`/`_` não são curinga (injeção/LIKE). Nenhum outro teste toca o SQL de busca.
Dúvida: A5 repete o 401 sem sessão que o exaustivo de app.auth já cobre, mas está no mesmo `it` da validação; mantido.

### apps/api/src/core/http/zod-validation.pipe.test.ts — TRIM — casos 9, remover 3
Motivo: o mapeamento issue → campo (um item por caminho, raiz = tipo do parâmetro `body`/`query`, aninhado `address.street`) é lógica própria do pipe: KEEP. Mas parte testa o zod.
Remover:
- "C8: devolve a saída do schema com transform aplicado" (comportamento do zod; `safeParse().data`)
- "C10: aponta o campo age em %j" (3 linhas: 151, -1, "30" — testa int/min/max do zod; o campo extraído já é provado por "C9: usa a mensagem do schema" e pelo aninhado)
- "C11: devolve a saída do schema ou lança ProblemException sem campo repetido nem mensagem vazia" (property com `fc.anything()`, redundante com C9/C10; a unicidade por campo vem do `filter` e é exercitada em C9)
Cobertura: nenhuma perda (o `filter` de unicidade roda em C9).

### apps/api/src/core/infra/attachments.test.ts — REMOVE — casos 6, remover 6
Motivo: constraints (kind, size ≥ 0, sha256 hex, storage_key único) e colunas da tabela `core.attachments`, que **nenhum código de produção usa** (só schema.ts, migração 0002 e um insert de apoio em lending/http/portal-loans.http.test.ts). As colunas repetem o que o `drizzle-kit check` do CI já compara com a migração.
Cobertura: `schema.ts` está excluído da cobertura; nada fica descoberto.
Dúvida: se o upload de comprovantes for retomado (RFC-005 §2), reescrever 1 caso de constraint então. A tabela em si é candidata a remoção em migração nova (decisão do dono).

### apps/api/src/core/infra/audit-log.test.ts — TRIM — casos 5, remover 4
Motivo: o que protege integridade é a CHECK de `actor_type`. O resto repete o schema/migração ou `core/public/audit.test.ts`.
Remover:
- "has exactly the columns of RFC-005 §2 with their types and nullability" (espelho da migração; drizzle-kit check)
- "records an admin change with before, after and ip" (= audit.test "stores ADMIN entry with all fields")
- "accepts actor type %s" (ADMIN/CLIENT/SYSTEM; todos os três tipos são gravados por testes http reais, ex.: payments-portal.http, payments-confirm.http)
- "indexes (entity_type, entity_id, at) for the entity history" (regex sobre `indexdef`)
Mantém: "refuses an actor type outside ADMIN, CLIENT, SYSTEM".
Dúvida: não há teste de append-only (UPDATE/DELETE) do audit_log em lugar nenhum deste lote; se o dono quiser a trava 4.5, é um teste a adicionar, não a manter.

### apps/api/src/core/infra/outbox-dispatcher.test.ts — TRIM — casos 12, remover 1
Motivo: núcleo de integridade (outbox transacional, idempotência por `processed_events`, rollback do evento inteiro com consumidor tardio falhando, limite de 5 tentativas, ordem e lote de 100, poller sem sobreposição): KEEP quase tudo; é o que garante que o caixa (ledger) não duplique nem perca evento.
Remover:
- "C7: last_error keeps at most 500 characters of the error message" (constante `slice(0,500)`; detalhe de log, não de integridade)
Dúvida: "C11: calls the dispatcher every 2000 ms..." afirma a constante 2000 e usa spy no dispatchOutbox; C12 já prova que o poller dispara ciclos e para no destroy. Mantido por provar o início/parada do poller e por segurança (outbox = dinheiro).

### apps/api/src/core/infra/outbox-error-paths.test.ts — TRIM — casos 2, remover 1 (+1 linha do it.each)
Motivo: arquivo criado só para ramos que "os testes protegidos não alcançam".
Remover:
- "records a thrown non-Error value as last_error" (consumidor lança string)
- linha `"db down"` (string) do it.each "poller survives a failing run and keeps polling (%s)"
Mantém a linha `new Error("db down")`: resiliência real (um erro do banco não derruba o poller nem trava o `running`).
Cobertura: `outbox-dispatcher.ts` e `outbox-poller.ts` perdem o ramo `String(error)` do ternário `error instanceof Error ? ... : String(error)`. Sugestão: trocar por `String(error)`/helper único sem ternário, ou aceitar.

### apps/api/src/core/infra/schema.test.ts — REMOVE — casos 3, remover 3
Motivo: (1) "stores an outbox event as pending with zero attempts" — insert/select com defaults; attempts 0 e last_error null já são asseridos em outbox-dispatcher C1/C3; (2) regex sobre `indexdef` do índice parcial (frágil, coberto por drizzle-kit check); (3) PK (consumer, event_id) de processed_events — o comportamento (mesmo evento, mesmo consumidor pulado; outro consumidor roda) é provado em outbox-dispatcher C4/C5.
Cobertura: schema.ts excluído; nada descoberto.

### apps/api/src/core/public/audit.test.ts — TRIM — casos 3, remover 2
Motivo: `recordAudit` é um `insert(auditLog).values(entry)`. Muitos testes http (payments-*, treasury account-entries, etc.) já leem `core.audit_log` e conferem a linha gravada. Mantém só a ida e volta direta com todos os campos (mapeamento de colunas, before/after jsonb, ip inet, at).
Remover:
- "stores SYSTEM entry with nullable fields as null"
- "rejects on duplicate id (primary key)" (comportamento do Postgres)
Cobertura: nenhuma perda (audit.ts é executado por todos os chamadores).

### apps/api/src/core/public/ids.test.ts — TRIM — casos 10, remover 2
Motivo: gerador de UUID v7 usado em todas as entidades. Vetor RFC 9562 A.6, limite máximo (máscaras de versão/variante: ffffffff-ffff-7fff-bfff-…), formato de `newId` e janela de tempo: KEEP.
Remover:
- "gives the zero lower bound" (variação trivial; o vetor RFC já prova a montagem)
- "throws RangeError for random length 11" (mesma condição de "length 9")
Dúvida: os outros 3 RangeError (unixMs -1, 1.5, 2^48) cobrem cada operando do `||`; são validação de função interna e podem sair se a cobertura de ramo permitir.

### apps/api/src/db/bootstrap.test.ts — TRIM — casos 6, remover 1
Motivo: dados iniciais (termos padrão com multa 200 bps/juros 100 bps/arredondamento 500; conta base) vêm do commit `fix(api): create initial default terms and base account on migrate (RF-40, ADR-0021)`: regressão de defeito real e afeta dinheiro. KEEP.
Remover:
- "returns false and does not duplicate when the fixed id already exists" (subconjunto de "does not duplicate anything when run twice")

### apps/api/src/db/columns.test.ts — REMOVE — casos 2, remover 2
Motivo: afirma `getSQLType() === "bigint"`/`"timestamp with time zone"` e `columnType` do drizzle: testa configuração do drizzle. O resultado real (money `*_cents` = bigint, instantes `*_at` = timestamptz) é provado no banco migrado por `db/conventions.test.ts`.
Cobertura: `columns.ts` é executado ao carregar qualquer schema; nada descoberto.

### apps/api/src/db/conventions.test.ts — KEEP — casos 7, remover 0
Motivo: guarda para toda tabela futura/atual, em 1 banco migrado: dinheiro `*_cents` bigint, taxas `*_bps` inteiro, instantes com fuso, sem timestamp sem fuso, sem FK entre schemas (ADR-0002), toda tabela com PK. Protege integridade e dinheiro, custo baixo.
Dúvida: "creates tables only inside the module schemas" e "gives every table a primary key" são de baixo risco real; candidatos secundários.

### apps/api/src/db/db-regen.test.ts — KEEP — casos 3, remover 0
Motivo: `db:regen` roda `git clean -fdq migrations/<módulo>`; o teste (dry-run) garante que só a pasta do módulo pedido é tocada. Migração mergeada é imutável, então apagar a errada é grave.
Dúvida: compara stdout literal e roda `node` por spawn (frágil/lento); não entra na cobertura (script .mjs). Se o dono não usa mais `db:regen`, remover script e teste juntos.

### apps/api/src/demo/seed-demo.test.ts — TRIM — casos 7, remover 5
Motivo: `seed-demo` é ferramenta de dev (dados de demonstração via API). O caso "creates 8 people, the capital entry and loans in every state, and is idempotent" é na prática um smoke ponta a ponta pelas rotas públicas (pessoas, aporte, contratos em todos os estados, idempotência) e fica. O resto é utilitário/mensagem.
Remover:
- "brasiliaDate › adds calendar days across month boundaries" (aritmética de data de um helper de seed)
- "seedDemo › fails with the step name when the API answers an unexpected status" (mensagem literal)
- "seedDemo › asks for db:seed when the base account does not exist" (mensagem literal)
- "fetchClient › returns null for an empty body and sends no content type without a body" (só afirma `status 200` em /health; o nome promete mais do que prova)
- "fetchClient › sends JSON bodies" (afirma 400 ao postar `{}`; testa a validação de people)
Mantém "fetchClient › returns a null body when the response is empty" (única a cobrir o ramo `text === ""`).
Cobertura: `seed-demo.ts` perde 2 ramos (`throw` em `ok()` e `account === undefined`). Alternativa: aceitar, ou apagar `src/demo`, `scripts/seed-demo.mts` e o script `db:seed-demo` se o dono não usa mais os dados demo.

### apps/api/src/log/redact-prototype.test.ts — REMOVE — casos 3, remover 3
Motivo: regressão (commit `fix(api): redact objects with an own constructor key`) de um helper **não usado por nenhum código de produção**. Em segurança normalmente seria KEEP; aqui o código que protege está morto.
Cobertura: se `redact.ts` for apagado junto, nada descoberto.
Dúvida: se o Joel quiser religar a redação (trava 4.7) no logger, manter este arquivo e ligar `redact` antes de qualquer limpeza.

### apps/api/src/log/redact.test.ts — REMOVE — casos 7, remover 7
Motivo: `redact()` (chaves cpf/phone/email/password/token em qualquer profundidade, imutabilidade, tipos não simples) não é importado por nenhum arquivo fora dos próprios testes (grep em apps/api, apps/web, packages). O logger Nest/`Logger.error` do filtro já loga só o nome da classe (sem mensagem). Testar `redact` hoje protege nada em produção.
Cobertura: apagar `log/redact.ts` com os testes (100% preservado).
Dúvida (segurança): o `describe.each` de 9 chaves sensíveis seria o conjunto a manter caso `redact` seja ligado ao logger; decisão do dono: ligar ou apagar.

## Observações do lote
- **Padrão de redundância**: a mesma regra provada em 3 camadas — 404/problem+json (filter, health, app), health ok (health, app, guard C7), IP do ator (actor.test, client-ip.test, guard C6), 401 sem sessão (app.auth it.each, exaustivo, guard C1/C8), validação zod (pipe unit + filter http).
- **Testes de teste**: `actor.test` (C13) valida os helpers `createTestApp`/`TEST_ADMIN_ACTOR`, que não são código de produção.
- **Andaime de cobertura**: `configure-app.test`, `outbox-error-paths`, "avisa no log", erros do seed-demo e `search-messages` existem para fechar ramo defensivo. Se o limite de 100% de ramos ficar, o caminho limpo é simplificar o código (ternários `instanceof Error`, guards de tipo do ETag, fallbacks de rótulo) em vez de manter mocks. Se o limite de branches for baixado, tudo isso sai sem mexer em produção.
- **Código de produção morto/sem uso**: `log/redact.ts` (sem importadores), tabela `core.attachments` (sem escrita/leitura), `core/http/openapi.ts` (só descreve /health, sem consumidor), e o seed-demo é só ferramenta de dev.
- **Ficam como núcleo do lote (não mexer)**: app.auth exaustivo (guard global), search.http, outbox-dispatcher (idempotência/rollback/ordem), env.test (produção), bootstrap (termos/conta base), conventions (dinheiro bigint, sem FK entre schemas), ids (RFC vector).
- Não encontrei DEF-* pendente ligado a estes arquivos. Fixes reais por git log: bootstrap (b46fc4f), redact-prototype (027ff08, mas em código morto), env.test (561b1d1/bb1ec4c endurecimentos de produção).

---

# Lote 3 — lending/http (testes HTTP de empréstimos)

Totais: arquivos 22 (KEEP 1 / TRIM 21 / REMOVE 0); casos 321 → remover 108 (34%)

Convenção: contei cada `it`/`it.each` como 1 caso (é o número do lote-3.txt). Quando proponho tirar só linhas de um `it.each`, digo quais. Sem edição no projeto; nenhum teste rodado.
Base de comparação (só leitura): `domain/loan-amendment|loan-cancellation|loan-transitions|forecast|portfolio-indicators.test.ts`, `application/loan-pricing|open-ended|scheduled-prepayment|loan-assessment.test.ts`.

## Arquivos (pasta `apps/api/src/lending/http/`)

### dashboard-forecast.http.test.ts — TRIM — casos 9, remover 2
Motivo: o resto prova SQL/fuso/status do dinheiro esperado (o `domain/forecast.test.ts` só soma). Validação do `days` é zod/pipe; guarda de sessão é genérica.
Remover:
- "A6: days outside 7..31 or not an integer answer 400 VALIDATION_FAILED as problem+json"
- "A6: without an admin session the route is refused"
Cobertura: pipe/guard seguem cobertos por outros testes de rota.

### dashboard-pending.http.test.ts — TRIM — casos 10, remover 3
Motivo: C12 repete o bloco vazio de dashboard-today C1; C10 repete a regra de C9 (só CONFIRMED/REVERSED fora); C14 é caminho defensivo (dado inconsistente).
Remover:
- "C12: without pending payments the block is {count 0, totalCents 0, items []}"
- "C10 (A6): once the payment leaves PENDING_REVIEW (confirmed) it leaves the block"
- "C14: a pending payment whose contract does not exist answers 500 instead of a partial item"
Cobertura: **C14 é o único que cobre `application/dashboard-today.ts:105`** (throw INTERNAL_ERROR). Remover o teste exige tirar/substituir esse guard (limite 100% de api).
Dúvida: C10 — troca de status pelo fluxo real; baixo risco de remover.

### dashboard-portfolio.http.test.ts — TRIM — casos 9, remover 3
Motivo: inadimplência/média/vencendo são risco de carteira (manter), mas a conta está em `domain/portfolio-indicators.test.ts`; HTTP fica só com o que é SQL/fuso (A1, A3, A4, A5, risk).
Remover:
- "A2: an empty portfolio has zero delinquency and zero everything" (domínio: "returns zeros for an empty portfolio")
- "A1: an ACTIVE loan without installments counts as current with zero balance"
- "A6: the call writes no row in any table" (frágil; mesma checagem em dashboard-today C24)
Dúvida: "A2: delinquencyBps ... rounded down" duplica o arredondamento do domínio, mas fica (dinheiro).

### dashboard-today.http.test.ts — TRIM — casos 28, remover 7
Motivo: baldes, saldo em aberto, multa/mora e carência (C15–C19) e fuso (C25/C26) são dinheiro: ficam. Saem os redundantes, tautológicos e de framework.
Remover:
- "C8 (A4): installments of an ACTIVE loan are listed next to the ignored ones" (dup de C7)
- "C9 (A4): an ACTIVE loan without installments adds nothing to the blocks"
- "C9 (A5): a partially paid installment due this week is PARTIAL with the open balance" (dup do C9 openCents/PARTIAL)
- "C12 (A6): count and totalCents of dueToday and dueThisWeek match the items" (tautológico)
- "C13 (A6): the overdue total is the sum of totalDueCents" (tautológico)
- "C24 (A15): the call writes no row in any table"
- "C27: an unknown query parameter is ignored" (framework)
Dúvida: ordenação C20–C22 é só UX; mantida.

### default-terms.http.test.ts — KEEP — casos 2, remover 0
Motivo: leitura da regra vigente e 404 (pequeno; base das condições copiadas na criação).

### default-terms-actor.http.test.ts — TRIM — casos 3, remover 1
Motivo: o `toEqual` do C10 (audit) já prova actor_id não nulo.
Remover:
- "C11 (A5): the update writes no audit row with a null actor_id"

### default-terms-update.http.test.ts — TRIM — casos 19, remover 7
Motivo: manter histórico append-only, auditoria, rollback atômico (C9), condições copiadas só na criação do contrato (C10, C12), PUT igual não grava (C19), 404. Saem formato/zod duplicado de `packages/schemas`.
Remover:
- "C5: the answer has exactly the five schema keys" (C1 já faz parse do schema)
- "C6: grace period 0 is accepted"
- "C11 (A6): the stored loan row is untouched by the PUT" (dup de C10)
- "C13: the rounding step is copied from the new terms on creation" (dup de loans-draft C2)
- "C15: a negative value answers 400 VALIDATION_FAILED on the field"
- "C16: an unknown key answers 400 VALIDATION_FAILED"
- "C16: values above the limits answer 400 VALIDATION_FAILED on each field"
(fica C14 como o representante de validação.)

### loans-activate.http.test.ts — TRIM — casos 24, remover 8
Motivo: cronograma CA-01, evento LoanActivated, renovação/renegociação (origem RENEWED/RENEGOTIATED), DEF-011 (C16/C17/C18) e FIRST_DUE_DATE ficam. Saem duplicatas e defensivos.
Remover:
- "C4: writes one audit row for the activation" (dup de loans-actor C7)
- "C7 (A4): inactive account answers 400 VALIDATION_FAILED on accountId, writing nothing" (mesmo caminho do C6)
- "C10b: unknown loan answers 404"
- "C15: a type without automatic schedule answers 400 VALIDATION_FAILED on type, writing nothing" (zod)
- "C16: an INSTALLMENT row without installment count (broken data) answers 500, writing nothing"
- "C17: switching an installment draft to SINGLE_PAYMENT without count 1 answers 400 on installmentCount" (dup de loan-pricing/draft)
- "C19: creating without default terms answers 500, writing nothing"
- "C20: internal notes are kept on create and the frequency can be changed on edit"
Cobertura: os dois 500 são os **únicos** que cobrem `application/loans-service.ts:1159` (contagem de parcelas nula) e `:412` (sem condições padrão). Remover os testes exige remover/ajustar esses guards.

### loans-actor.http.test.ts — TRIM — casos 7, remover 1
Motivo: auditoria com ator (segurança) ficam as 6 rotas; o agregado C11 é redundante com os 6 `toEqual`.
Remover:
- "C11 (A5): no loan audit row written by these routes has a null actor_id"
Dúvida: as 6 são variações do mesmo padrão; manter por ser trilha de auditoria.

### loans-amend.http.test.ts — TRIM — casos 18, remover 9
Motivo: ficam o caminho feliz com os dois eventos de Caixa, duas emendas seguidas (idempotência do Caixa), taxa-só, SINGLE_PAYMENT, os bloqueios que usam consulta real (renovação, origem, pagamento, Pix) e GET /amendment. Os status são 100% cobertos por `domain/loan-amendment.test.ts`.
Remover:
- "refuses SINGLE_PAYMENT with the current installment count (400) and writes nothing" (loan-pricing/schema)
- "refuses a first due date not after the disbursement (RN-C04) and writes nothing" (dup de activate C8)
- o `it.each` de validação (319; unknown personId / inactive account / unknown account) — dup de draft C3 e activate C6
- "refuses an invalid body (400)"
- o `it.each` de If-Match (338; sem/obsoleto) — dup de activate C10 e draft C10/C11 (dúvida: é a única prova da versão em /amend)
- "answers 404 for an unknown loan" (POST)
- `it.each` "blocks a %s loan" (6 status: dup do domínio)
- do `it.each` "blocks a loan with a %s payment": linhas PENDING_REVIEW, REVERSED, REJECTED (fica CONFIRMED)
- "answers 404 for an unknown loan" (GET /amendment)

### loans-cancel.http.test.ts — TRIM — casos 12, remover 4
Motivo: cancelamento com estorno de pagamentos e desembolso, Caixa a zero, idempotência, rollback atômico e split de eventos são dinheiro/integridade: ficam.
Remover:
- `it.each` (289) DRAFT/WRITTEN_OFF/RENEWED → 422 (dup de `domain/loan-cancellation.test.ts`; o 422 já é provado por "a second cancel is refused")
- "validates the reason, the version and the id"
- "a contract with no payment lists only the disbursement"
- "returns 404 for an unknown loan" (GET /cancellation)

### loans-draft.http.test.ts — TRIM — casos 20, remover 9
Motivo: ficam criação (número, cópia dos termos ADR-0008, sequência anual na mesma transação, aviso), PATCH com If-Match, bloqueios de status e cancelamento do rascunho.
Remover:
- "C4: principal zero answers 400 VALIDATION_FAILED on principalCents" (zod)
- "C5: invalid installment count answers 400 VALIDATION_FAILED on installmentCount" (zod/pricing)
- "C6 (RFC-006): INTEREST_ONLY needs fixedInstallmentCents and interestBase and takes no installmentCount" (open-ended.test `requireOpenEndedFields`)
- "A4: writes exactly one audit row for the creation" (auditoria do ator já em loans-actor)
- "C9: accepts the quoted version form of If-Match and writes an audit row"
- "C11 (A6): wrong version answers 409 VERSION_CONFLICT" (fica C10 sem If-Match; dúvida: C11 é a prova do conflito real)
- "C13 (A7): a CANCELLED loan answers LOAN_NOT_EDITABLE" (dup de C12)
- "C16 (A8): writes an audit row for the cancellation, after the creation row"
- "answers 409 VERSION_CONFLICT on a wrong version and 404 on an unknown loan" (cancel)

### loans-version.http.test.ts — TRIM — casos 5, remover 3
Motivo: ficam C2 (detalhe traz a versão) e C3 A3 (PATCH sobe a versão; ativar com ela dá 200). Os 409 já existem por rota.
Remover:
- "C3 (A4): activate with the version of before the edit answers 409 VERSION_CONFLICT, writing nothing" (activate C10)
- "C3 (A4): cancel with the version of before the edit answers 409 ... with the detail version, 200" (draft)
- "C3 (A4): write-off with the version of before the activation answers 409 ... 200" (write-off C7)

### loans-installment-amount.http.test.ts — TRIM — casos 11, remover 6
Motivo: ficam persistência da taxa 833, cronograma 4×1.000 sem arredondar, valor fora do passo (R$ 5,00), quitação com 4 pagamentos reais e emenda de ativo. Os outros seis repetem `application/loan-pricing.test.ts` (`creationPricing`/`amendedPricing`).
Remover:
- "a contract by rate keeps no installment amount"
- "refuses rate and amount together, and neither"
- "refuses installments that do not cover the principal, saying which field"
- "PATCH with a new amount recalculates the rate; with a new rate it drops the amount"
- "PATCH that changes the principal keeps the amount and recalculates the rate"
- "PATCH that makes the installments not cover the principal is refused"

### loans-open-ended.http.test.ts — TRIM — casos 24, remover 6
Motivo: ficam criação, RN-C21/C24/C26/C27, poller (idempotência, recuperação), cotações de quitação/antecipação, renegociação, emenda, baixa, dashboard por SQL. Saem mock, defensivo e validação duplicada.
Remover:
- "ensureOpenEndedInstallments leaves alone an unknown loan and one that is not open-ended" (defensivo)
- "an unexpected failure of the prepayment quote is not disguised as a business error" (usa `vi.spyOn`, teste de mock)
- "turning a draft into INTEREST_ONLY needs the interest base" (`requireOpenEndedFields`)
- "INTEREST_ONLY refuses the installment-amount mode and needs the rate" (schema)
- "update validates merged conditions: type switch, base, fixed, count" (6 asserts de validação; `scheduledChangesOf`/schema)
- "dashboard lists open-ended loans without a prepayment for 6 months or more" (dup de `dashboardOpenEndedOf` no domínio/application)
Cobertura: o spy cobre o ramo de repasse de erro em `open-ended-view`/controller de cotação; confirmar com `--coverage` antes de apagar (dúvida). `open-ended.ts:40/42` (`throw new Error`) são cobertos pelo caso "unknown loan"; ver se `open-ended.test.ts` os cobre.

### loans-read.http.test.ts — TRIM — casos 21, remover 7
Motivo: lista, filtros, paginação, multa no detalhe (C7), DEF-011 (C7c), pagamento pendente/estornado (C9) e estorno (C12) ficam.
Remover:
- "C6: a loan whose person no longer exists answers 500"
- "C12: a loan type outside the public contract answers 500"
- "C12: a loan whose person no longer exists answers 500" (dup do primeiro)
- "C7b: exposes the real row version, so an edit bumps it and activate works with the new one" (dup de loans-version C3 A3)
- "C8 (A4): paidCents counts the confirmed allocations of each installment" (coberto por C7/C9)
- "C12: a DRAFT has no installments and a DAY frequency is kept" (DAY dup de activate C18)
- "C12: answers 404 for an unknown loan and 400 for a malformed id" (framework)
Cobertura: **`loans-service.ts:161`** (pessoa inexistente) só é coberto por estes três testes (lista e detalhe); o ramo "tipo fora do contrato" não confirmei onde está (não achei `INTERNAL_ERROR` para ele; provavelmente um `throw` do mapper de visão), sem outro teste conhecido. Confirmar com `--coverage`. Remover exige trocar os guards por asserção tipada ou `/* v8 ignore */` (decisão do coordenador).
Dúvida: "C10 grace só isenta encargos" duplica parte de dashboard-today C17; mantido (dinheiro).

### loans-renegotiate.http.test.ts — TRIM — casos 12, remover 3
Motivo: ficam principal = saldo, capitalizado, origem intacta, vencido permitido. As recusas são zod/duplicata.
Remover:
- "C14: answers 404 for an unknown loan and 400 for an invalid id"
- "C14: a missing firstDueDate or an unknown field answers 400 and creates nothing"
- "C14: an import origin without a count, or a SINGLE_PAYMENT origin with a count other than 1, answers 400" (derruba constraint; defensivo)
Ajuste: no `it.each` "C13 ... %s answers 409 LOAN_NOT_ACTIVE" ficar só com uma linha (ex.: PAID_OFF); o restante é `canRenegotiate` do domínio.
Dúvida: "C10 ... nothing overdue or paid in part" é variação do C10 anterior (fica).

### loans-renew.http.test.ts — TRIM — casos 16, remover 4
Motivo: ficam RN de juros pagos (C8/C9), principal em aberto, origem intacta, sem rastro de Caixa, SINGLE_PAYMENT e importado.
Remover:
- "C10 (A3): an overdue installment with nothing paid blocks" (mesmo código/caminho do C8)
- "C14: answers 404 for an unknown loan and 400 for an invalid id"
- "C14: a missing or invalid firstDueDate, or an unknown field, answers 400"
- "C14: a SINGLE_PAYMENT origin with a count other than 1, or an import origin without a count, answers 400" (derruba constraint)
Ajuste: o `it.each` de C13 pode ficar com uma linha (PAID_OFF).
Dúvida: C3 (`toMatchObject` grande com cópia dos termos) é frágil, mas cobre a regra "renovar copia os termos"; mantido.

### loans-scheduled-prepayment.http.test.ts — TRIM — casos 34, remover 18
Motivo: o caso do Joel (simulação e ativação), taxa equivalente gravada, pagamentos (REGULAR, ordem de encargos, quitação sem juro futuro), PREPAYMENT recusado e renegociação para o tipo ficam. As recusas 400 de simulação/criação/edição/renegociação repetem `application/scheduled-prepayment.test.ts` (`scheduledChangesOf`, termos de renegociação, mapeamento do erro do motor) e o schema.
Remover:
- "gives the same schedule by explicit positions as by periodicity" (a ativação por posições cobre)
- "does not depend on today: a first due date in the past still simulates"
- `it.each` "refuses $name" da simulação (6 linhas)
- "refuses a periodicity that never lands on an installment (every 7 of 6)"
- "refuses a fixed installment that cannot cover the principal share (negative interest)"
- "only simulates the new type on the server"
- "never accepts the equivalent rate from the client"
- "refuses scheduled prepayment fields in the other types"
- "RF-204: a DRAFT accepts a new fixed installment and positions, storing them and recalculating"
- "a DRAFT refuses an edit that makes the total pass no longer the principal"
- "a DRAFT refuses a rate in this type, and scheduled fields in another type"
- "T-API-04 (CA-CP-08, RN-CP07): an ACTIVE contract is not edited" (dup de amend/draft LOAN_NOT_EDITABLE)
- "refuses a first due date that is not after the disbursement" (activate C8)
- "other types show no scheduled prepayment fields"
- "a renegotiation cannot choose this type for the new contract" (nome enganoso; na prática "falta de campos", já no `it.each` da renegociação)
- "a contract with a daily frequency is activated with daily due dates" (dup de activate C18)
- `it.each` "refuses $name" da renegociação (4 linhas)
- "refuses reinforcement fields on another type" (renegociação)
Dúvida: "T-API-08 / RFC-009 §3.8: a renewal of this type becomes a regular INSTALLMENT contract" usa /renegotiate (nome diz renewal): manter, mas renomear.

### loans-write-off.http.test.ts — TRIM — casos 8, remover 1
Motivo: baixa é perda contábil; ficam C1, evento parseado, motivo obrigatório, não-ACTIVE, versão (única prova de versão no write-off depois de limpar loans-version).
Remover:
- "C7b: unknown loan answers 404"
Dúvida: "C2 the reason is stored trimmed" é trivial, mas barato; mantido.

### payoff-quote.http.test.ts — TRIM — casos 5, remover 1
Motivo: cotação de quitação é dinheiro (C13 e C14 fixam valores exatos em duas datas); sobreposição com `loan-assessment.test.ts`, mas o HTTP prova a consulta de parcelas/alocações.
Remover:
- "C16: answers 404 for an unknown loan and 400 for a missing or invalid date or id" (framework/pipe)
Dúvida: C14 (soma das componentes) é parcialmente tautológico, mas mostra a mora crescendo na segunda data; mantido.

### portal-loans.http.test.ts — TRIM — casos 24, remover 5
Motivo: isolamento por pessoa (CPF A×B), 404 idêntico, vazamento de chaves/segredos e guarda de sessão são segurança: ficam (conservador). Saem os triviais e a bateria pesada.
Remover:
- "C2 (A1): a person with no loans gets {items: []}"
- "C4b: shows an empty schedule, no next installment and nothing outstanding"
- "C9 (A5): an id that is not a uuid also gives the same 404"
- `it.each` "C15 (A9): %s %s is never 2xx" (8 linhas; rota inexistente cai em 404 do framework)
- "C15 (A10): a battery of reads changes no row count in any table"
Dúvida: `it.each` C11 (5 status → 404) é a mesma consulta com 5 valores; mantido por ser acesso/segurança.

## Observações do lote

1. **Padrão repetido**: 404 de id desconhecido, 400 de corpo inválido e 409 de If-Match estão em quase todos os arquivos (draft, activate, amend, cancel, version, renegotiate, renew, write-off, payoff). Deixei um por rota (a prova real do cabeçalho está em draft C10, activate C10 e write-off C7). Validação de formato é zod/pipe, coberta em `packages/schemas`.
2. **Status × bloqueio**: `it.each` de status em amend, cancel, renegotiate e renew repete `loan-amendment`, `loan-cancellation` e `loan-transitions` do domínio. Reduzir a uma linha (ou nenhuma, onde o HTTP usa consulta própria, como origem/sucessor/pagamento/Pix).
3. **Preço/validação duplicados** em loans-installment-amount, loans-draft, loans-open-ended e loans-scheduled-prepayment contra `loan-pricing.test.ts`, `open-ended.test.ts` e `scheduled-prepayment.test.ts`.
4. **Defensivos "responde 500" que só fecham cobertura** (limite 100% em `apps/api/vitest.config.ts`): activate C16/C19, read C6/C12×2, pending C14, e a `renegotiate/renew C14` que derruba constraint. Guards de produção sem outro teste: `loans-service.ts:161` (pessoa inexistente), `:412` (sem condições padrão), `:1159` (contagem nula), `dashboard-today.ts:105`, `scheduled-prepayment.ts:56`, mapper do tipo fora do contrato. Para remover esses testes é preciso, no mesmo commit, trocar o guard por tipo/asserção ou marcar `v8 ignore`; não fazer só a remoção, pois o gate de cobertura quebra.
5. **Mock/espião**: único caso em loans-open-ended ("an unexpected failure ... not disguised").
6. **"Escreve nada em nenhuma tabela"**: today C24, portfolio A6, portal C15 (bateria) — varrem todas as tabelas, são frágeis (qualquer tabela nova) e de pouco valor.
7. **Custo**: cada arquivo sobe `AppModule` completo com PGlite migrado e seed próprio (22 vezes); não é caso a remover, mas é o maior custo de tempo do lote (loans-scheduled-prepayment 734 linhas, portal-loans 602). Um helper comum de bootstrap reduziria linhas, fora do escopo desta auditoria.
8. **Dinheiro/segurança a preservar** (não tocar): cronograma CA-01, parcela fixa sem arredondar, multa/mora/carência no dia, cancelamento com estorno e rollback atômico, Caixa idempotente em emendas, histórico append-only e auditoria de default_terms, sequência numérica na mesma transação, DEF-011 (conta herdada, originLoanId), isolamento do portal.
9. Contagem baseada nos números do lote-3.txt (grep de `it`); linhas de `it.each` somam mais casos reais que 321.

---

# Lote 4 — apps/api/src/lending (domain, application, infra, public)

Totais: arquivos 21 (KEEP 3 / TRIM 11 / REMOVE 7); casos 161 (contagem de `it` do lote-4.txt, `it.each` conta 1) → remover 77 (48%)

Legenda de cobertura: limite 100% (lines/branches/functions/statements) na api; `schema.ts` e `*.test.ts` fora da cobertura. "Dep. cobertura" = o teste só fecha um ramo que nenhum outro fecha; remover exige antes decidir sobre o código.

## domain

### lending/domain/loan-transitions.test.ts — REMOVE — casos 5, remover 5
Motivo: `loan-transitions.ts` (canEdit/canCancel/canActivate/canRenew/canRenegotiate/canWriteOff) é **código morto na API**: nenhum import fora do próprio teste (os homônimos do web, em `apps/web/components/loans/loan-actions.ts`, são outra implementação). Suítes triplicadas (it.each + "aceita X" + it.each "recusa") e testes de "pureza" que leem o fonte com regex (frágeis). Só `feat` (ab599a1, 4309e9d), sem `fix:`.
Remover: arquivo inteiro.
Cobertura: apagar também `loan-transitions.ts`; senão ele fica a 0% e quebra o limite.

### lending/domain/loan-status.test.ts — REMOVE — casos 6, remover 6
Motivo: 6 `it`, um valor cada de `isClosedForPayments`. Usado em `payments/application/preview-allocation.ts`; coberto por `payments-create.http.test.ts` (it.each PAID_OFF/RENEWED/RENEGOTIATED/CANCELLED) e `allocation-preview.http.test.ts` (C16, WRITTEN_OFF/recuperação).
Remover: arquivo inteiro.
Cobertura: mantida pelos http de payments.

### lending/domain/reversal.test.ts — REMOVE — casos 8, remover 8
Motivo: `isReversalBlocked`/`reopensOnReversal` (usados em `payments-service.ts`) são cobertos por `payments/http/payments-reverse.http.test.ts`: bloqueio RENEWED/RENEGOTIATED (C13/C14), PAID_OFF→ACTIVE com saldo (C10), PAID_OFF sem saldo (C12), ACTIVE e WRITTEN_OFF/recuperação (C7).
Remover: arquivo inteiro.
Cobertura: mantida via http.
Dúvida: é regra de estorno (dinheiro), mas o http tem os mesmos cenários ponta a ponta com asserção de estado.

### lending/domain/loan-cancellation.test.ts — REMOVE — casos 5, remover 5
Motivo: `cancelBlockOf` coberto por `lending/http/loans-cancel.http.test.ts` (ALREADY_CANCELLED, it.each DRAFT/WRITTEN_OFF/RENEWED = NOT_CANCELLABLE, FROM_ROLLOVER, HAS_SUCCESSOR, cancela ACTIVE e PAID_OFF, GET explica o bloqueio). Só a prioridade CANCELLED+origin é exclusiva (trivial).
Remover: arquivo inteiro.
Cobertura: mantida via http (conferir ramo da prioridade ao rodar a cobertura).

### lending/domain/loan-amendment.test.ts — REMOVE — casos 7, remover 7
Motivo: `amendBlockOf` coberto por `loans-amend.http.test.ts` ("bloqueios": it.each 6 status NOT_ACTIVE, FROM_ROLLOVER, HAS_SUCCESSOR, it.each 4 status HAS_PAYMENTS, HAS_PIX_CHARGES). Exclusivo: "reports the first reason in the documented order" (ordem de prioridade, só mensagem de UX).
Remover: arquivo inteiro.
Cobertura: via http.
Dúvida (leve): se quiser manter a ordem de prioridade, guardar só aquele `it`.

### lending/domain/forecast.test.ts — REMOVE — casos 3, remover 3
Motivo: `buildForecast` coberto por `dashboard-forecast.http.test.ts` A1–A6 (janela zerada, parcial/pago/atrasado, status excluídos, received só CONFIRMED, totais = soma dos dias, parcela fora da janela). Não coberto: soma de 2 parcelas no mesmo dia (trivial).
Remover: arquivo inteiro.
Cobertura: via http.

### lending/domain/portfolio-indicators.test.ts — TRIM — casos 5, remover 4
Motivo: manter só o que o http não cobre (limite inferior da janela de 30 dias: hoje conta, ontem não; o http A5 só cobre o limite superior).
Remover:
- "returns zeros for an empty portfolio" (http A2)
- "classifies loans and rounds delinquency down" (http A1/A2)
- "averages days overdue rounding down" (http A3)
- "treats an installment without payments as not partial"
Manter: "counts ending soon only inside the 30-day window".
Cobertura: via http; conferir ramos de arredondamento.

## application

### lending/application/loan-assessment-charges.test.ts — KEEP — casos 4, remover 0
Motivo: regressão de defeito real (`fix(lending): show charged, paid and open late charges per installment`, 79394e1, encargos "escondidos"). Dinheiro. Nenhum http testa `lateChargesChargedCents`/Paid.

### lending/application/loan-assessment.test.ts — TRIM — casos 10, remover 2
Motivo: histórico de pagamentos, quitação e desconto (RFC-007 D-13 / ADR-0024) são dinheiro; http `payoff-quote` só cobre sem desconto e sem histórico. Remover só o redundante.
Remover:
- "C14: the balance is the open amount plus the charges, not counting the fine twice" (127000 já provado em "C15: payoff quote…equals the detail balance")
- "without discount the detail reports discountCents 0" (trivial; discountCents 25000 já testado)
Dúvida: manter "C15: the rollover figures use the same charges" (rolloverFigures).

### lending/application/loan-pricing.test.ts — TRIM — casos 17, remover 7
Motivo: parte duplica `loans-installment-amount.http.test.ts` e os de amend.
Remover:
- creationPricing: "by installment: rate is calculated (833 bps) and the amount is kept"
- creationPricing: "by rate: no amount"
- creationPricing: "SINGLE_PAYMENT counts one installment" (subsumido por "SINGLE_PAYMENT ignores a stored installment count…")
- creationPricing: "installments below the principal are a validation error on the amount field"
- amendedPricing: "a new amount recalculates the rate"
- amendedPricing: "a new rate drops the amount"
- amendedPricing: "installments that no longer cover the principal are a validation error"
Manter: "neither rate nor amount…", "changing principal, count, frequency or type…" (417/500/625 bps, único), "nothing about pricing changes", "a contract by rate is untouched…", "SINGLE_PAYMENT ignores a stored count / null count", "errors that are not schedule errors…RangeError" e os 3 INTEREST_ONLY.
Cobertura: dependência — "neither rate nor amount" (ramo defensivo, zod já exige um dos dois) e o ramo `!(error instanceof ScheduleError)` só são cobertos aqui; por isso ficam.
Dúvida: INTEREST_ONLY em amendedPricing (http loans-open-ended só cobre POST).

### lending/application/open-ended-view.test.ts — TRIM — casos 12, remover 1
Motivo: cálculo financeiro único (reforço antes/depois, effectiveFromDueDate, parcela parcial, contrato sem fim, prepaymentsThisMonth); o http só cobre o caso simples.
Remover: "the portal quote has no shortcuts" (`Object.keys(quote).sort()`, frágil; portal coberto por `payments/http/portal-pix-prepayment.http.test.ts`).

### lending/application/open-ended.test.ts — TRIM — casos 8, remover 4
Motivo: guardas de narrowing que o CHECK `loans_type_fields_check` torna inalcançáveis, com asserção de mensagem literal; e caminho feliz já coberto por http.
Remover:
- "refuses a contract without fixed installment or interest base"
- "refuses a contract without disbursement date"
- "keeps the rows as they are for a closed schedule or a contract not yet disbursed"
- "passes the fixed installment and a valid base through"
Também: no `it.each` de requireOpenEndedFields, tirar as linhas `[undefined, "CURRENT_BALANCE"]` e `[60000, undefined]` (mesmo ramo de null).
Manter: "adds the installments whose period already started…" (pendências, dinheiro), "counts only the installments written after the latest prepayment", "keeps a frequency in days".
Cobertura: **dependência** — os dois `throw new Error` de `openEndedTermsOf` e as guardas de `rowsWithPending` ficam descobertos. Decisão do dono: remover as guardas (CHECK do banco já garante) ou aceitar o teste.

### lending/application/scheduled-prepayment.test.ts — TRIM — casos 16, remover 5
Motivo: 5 cenários repetidos por `loans-scheduled-prepayment.http.test.ts`.
Remover:
- "computes the equivalent rate and maps an engine error to the fixed installment field"
- "joins the due dates to the engine rows and refuses a first due date not after the disbursement"
- "sorts explicit positions, expands the periodicity and refuses one that falls on no installment"
- scheduledChangesOf: "refuses an edit whose total does not pass the principal"
- scheduledChangesOf: "takes the scheduled fields of a draft of another type when the request switches to this type"
Manter: "reads the terms of a stored contract and refuses an incomplete one" (ramo INTERNAL_ERROR defensivo), "reads the terms of a request…", "builds the renegotiation terms…" (posições + referenceRate não estão no http) e os demais scheduledChangesOf.
Cobertura: **atenção** — "sorts explicit positions…" é o único que força o ramo vazio de `positionsOf` (nem periodicidade nem posições); se a cobertura cair, manter esse `it`.
Dúvida: alto valor financeiro; conferir cobertura antes de apagar.

## infra

### lending/infra/loans.test.ts — TRIM — casos 17, remover 6
Motivo: protege integridade (CHECKs de `loan_number` AAAA-NNNN, status exige `disbursed_at`, `loans_type_fields_check`, installment_count por tipo, unique, FK de origem): manter. Sai o que só espelha o `schema.ts`.
Remover:
- "has exactly the columns of RFC-005 §4"
- "has the indexes of RFC-005 §4" (índices únicos já são provados pelos testes de unique)
- "fills capitalized_amount_cents, version and the instants by default"
- it.each "accepts the type %s" (3 linhas)
- it.each "accepts the origin_type %s" (3 linhas)
- "accepts an origin loan that exists in lending" (a recusa de FK continua)
Cobertura: não depende (schema.ts excluído).

### lending/infra/installments.test.ts — TRIM — casos 9, remover 4
Motivo: manter CHECK total = principal+juros, unique (loan_id, number), scheduled_prepayment 1..total (RFC-009 §3.2), FK.
Remover:
- "has exactly the columns of RFC-005 §4"
- "has the indexes of RFC-005 §4"
- "fills created_at by default"
- "accepts an installment with only interest (INTEREST_ONLY, RFC-002 §3.4)" (trivial; INTEREST_ONLY tem http)
Dúvida: o it.each de `number` inválido (0/negativos) é variação; manter por ser CHECK.

### lending/infra/default-terms.test.ts — TRIM — casos 8, remover 5
Motivo: manter CHECKs negativos (it.each), unique/ano de `loan_number_sequences` e `last_value` negativo (numeração anual de contratos = integridade).
Remover:
- "has exactly the columns of RFC-005 §4" (default_terms)
- "fills rounding_step_cents with 500 and created_at by default"
- "keeps the history: many rows with different effective_from"
- "has an index on effective_from to find the current terms"
- "has exactly the columns of RFC-005 §4" (loan_number_sequences)
Dúvida: o valor 500 do default é regra de negócio; os http `default-terms*` já exercitam o default.

### lending/infra/loans-account.test.ts — TRIM — casos 4, remover 1
Motivo: `loans_account_id_check` (conta anulável em DRAFT/CANCELLED, obrigatória nos demais; E10-F01) é integridade; manter C9–C11.
Remover: "still accepts an ACTIVE loan that has an account_id" (controle positivo já feito por `loans.test.ts`).

### lending/infra/loan-repository.test.ts — REMOVE — casos 2, remover 2
Motivo: banco falso que devolve zero linhas só para cobrir `throw new Error("loan … returned no row")` ("que um banco real nunca produz"); asserção de mensagem literal; teste de mock.
Remover: arquivo inteiro.
Cobertura: **dependência** — os ramos "returned no row" de `loan-repository.ts` (nextLoanNumber, cancel, updateDraft, activate, settleOrigin) ficam descobertos. Para remover o teste, o dono deve apagar as guardas (ex.: `rows[0]!`/asserção de tipo) ou usar `/* v8 ignore */`.

### lending/infra/open-ended-poller.test.ts — KEEP — casos 4, remover 0
Motivo: job de fundo (idempotência/robustez): sobreposição de rodadas, falha por contrato não derruba os demais, falha de leitura logada. Usa timers falsos e mock, mas cobre comportamento que o http (que só chama `poller.run`) não cobre.
Cobertura: as variantes `Error` vs string dos `it.each` fecham ramo de `instanceof Error`; manter.
Dúvida: "runs on bootstrap and every interval until destroyed" é teste de agenda/fiação; só sai se o dono achar que o ramo `onModuleInit/Destroy` é coberto em outro lugar.

## public

### lending/public/loan-for-payment.test.ts — KEEP — casos 5, remover 0
Motivo: porta lida por payments (parcelas ordenadas, sucessor, lock FOR UPDATE) contra PGlite real; `forUpdate` é usado em `payments-service` e `portal-pix-service` (segurança contra pagamento em duplicidade).
Cobertura: "answers null for an unknown loan…" e "answers an empty map for no ids" fecham ramos de `payment-loan-reader.ts`/`findLoanNumbers`; manter.
Dúvida: "answers null…" tem 404 coberto em `payments-create.http` C9, mas o ramo `forUpdate=true` do reader é só deste teste.

### lending/public/portfolio-figures.test.ts — TRIM — casos 6, remover 2
Motivo: valores de dinheiro (principal em aberto, baixados líquidos de recuperação, previsão por mês, comparação com `quotePayoff`; E12 D7/D8). Dois cenários são subconjuntos do portfólio completo.
Remover:
- "subtracts a partial principal allocation and forecasts only what is still open" (L1 isolado, já está no portfólio completo)
- "leaves a renewed loan out of the active principal and of the forecast" (L2/L6 já excluídos no portfólio completo)
Manter: vazio, "sums open principal by status and matches the payoff quote…", baixados líquidos de recuperação, "forecasts by due month, ignores reversed allocations…".
Dúvida: conservador, é dinheiro; se o dono preferir, manter os 6.

## Observações do lote
- **Código morto**: `lending/domain/loan-transitions.ts` não tem uso na API; apagar junto com o teste.
- **Domain puro duplicado pelo http**: loan-status, reversal, loan-cancellation, loan-amendment, forecast e 4/5 de portfolio-indicators são funções pequenas já exercitadas ponta a ponta pelos http (lending e payments). Sai tudo, e o http mantém a cobertura. Só vale conferir ramos de prioridade (cancel/amend) ao rodar `vitest --coverage` depois.
- **Contrato SQL de colunas/índices exatos** ("has exactly the columns", "has the indexes", defaults) só espelha o `schema.ts`, e o `schema.ts` é excluído da cobertura. Sai (9 casos). Os CHECKs/unique/FK de negócio ficam.
- **Dependências de cobertura (100%)**: open-ended.ts (guardas), loan-repository.ts ("returned no row"), loan-pricing.ts (ramos defensivos), scheduled-prepayment.ts (`positionsOf` vazio, INTERNAL_ERROR). Estes testes só fecham ramo defensivo; antes de remover, apagar a guarda ou marcar `v8 ignore`. No relatório, os de open-ended e loan-repository estão marcados para remover; os de loan-pricing e scheduled-prepayment, para manter.
- **Mantidos**: regressão de defeito real (loan-assessment-charges, `fix` 79394e1), CHECKs de integridade, numeração anual de contratos, lock FOR UPDATE, poller (sobreposição/falha), cálculo de quitação/desconto/previsão.
- O outro agente audita `lending/http`; usei só leitura nele para confirmar duplicidade (loans-cancel, loans-amend, dashboard-forecast, dashboard-portfolio, payoff-quote, loans-installment-amount, loans-open-ended, loans-scheduled-prepayment). Nenhum teste foi executado e nada foi alterado no projeto.

---

# Lote 5 — payments/http (testes HTTP de pagamentos)

Totais: arquivos 15 (KEEP 5 / TRIM 10 / REMOVE 0); casos 245 → remover 47 (19%)

(Contagem de casos = a do lote-5.txt, com as linhas de `it.each` expandidas.)

Critério aplicado: dinheiro e segurança em dúvida = KEEP. A duplicata canônica das recusas transversais
(status não pendente, If-Match, 404, id não UUID, corpo com chave, paidAt fora da faixa, empréstimo fechado)
é `payments-confirm-refusals.http.test.ts` (snapshot de 8 tabelas antes/depois). Os arquivos de confirm,
create, reject, reverse e preview repetem as mesmas recusas. Corpo malformado (zod) só tem teste aqui:
`packages/schemas` só tem `pix-key-value.test.ts` para pagamentos. Por isso mantive pelo menos um caso por
ramo de validação.

## Arquivos

### apps/api/src/payments/http/allocation-preview.http.test.ts — TRIM — casos 20, remover 5
Motivo: a distribuição (C1–C6), os saldos (C7–C8) e o `paysOff` protegem dinheiro e ficam. As recusas de
empréstimo fechado repetem o mesmo ramo que create e confirm-refusals cobrem, e o eco de campos é trivial.
Remover:
- "C6: the response echoes the loan, the date and the amount" (só eco; C1–C3 já conferem os mesmos campos)
- "C10 (A8): a %s loan answers 422 LOAN_CLOSED_FOR_PAYMENTS without successor and writes nothing", linhas RENEWED, RENEGOTIATED e CANCELLED (fica PAID_OFF)
- "C11 (A9): a %s loan with a successor carries successorLoanId and writes nothing", linha RENEGOTIATED (fica RENEWED)

Cobertura: nada fica descoberto. Cada ramo continua com uma linha neste arquivo, e os mesmos ramos são cobertos em create e confirm-refusals.
Dúvida: "C12: a future paidAt" e "C12: paidAt before the disbursement" ficam. Têm a borda "hoje em Brasília é aceito", que é data de dinheiro.

### apps/api/src/payments/http/payments-actor.http.test.ts — TRIM — casos 6, remover 1
Motivo: rastreabilidade de ator (`created_by`, `confirmed_by`, `rejected_by`, `reversed_by` e linha de auditoria ADMIN) é segurança/auditoria; fica. O C11 só repete o C5, que já confere `actor_id` e `actor_type` das 4 ações.
Remover:
- "C11 (A5): no audit row written by the payment routes has a null actor_id"

Cobertura: nada descoberto. O C5 cobre o mesmo ramo.

### apps/api/src/payments/http/payments-confirm-refusals.http.test.ts — KEEP — casos 11, remover 0
Motivo: é a cópia canônica das recusas de confirmação (A20). Compara um snapshot de 8 tabelas (payments, allocations, installments, loans, accounts, ledger, audit, outbox). É integridade de dinheiro, e o "sanity check" prova que o snapshot enxerga mudança.
Cobertura: é a base para remover as recusas duplicadas de `payments-confirm.http.test.ts`.

### apps/api/src/payments/http/payments-confirm.http.test.ts — TRIM — casos 33, remover 12
Motivo: alocação (C1–C7), eventos e auditoria (C8–C11, incluindo o rollback em uma transação), PAID_OFF (C12–C14), reativação (C16) e recovery (C17) são dinheiro e integridade; ficam. O bloco de recusas (C15, C18–C24) repete quase tudo o que `payments-confirm-refusals` já testa, com uma verificação mais fraca.
Remover:
- "C15 (A12): a payment of a DRAFT loan answers 409 LOAN_NOT_ACTIVE and stays PENDING_REVIEW" (duplicado por confirm-refusals "A20: a payment of a DRAFT loan answers 409 LOAN_NOT_ACTIVE and nothing is written")
- "C18 (A15): a %s payment answers 409 PAYMENT_NOT_PENDING" (as 2 linhas, CONFIRMED e REVERSED)
- "C19 (A16): If-Match %s answers 409 VERSION_CONFLICT" (as 3 linhas: 2, "abc", null)
- "C20 (A17): an amount above the balance now answers 422 PAYMENT_EXCEEDS_BALANCE"
- "C21 (A18): a PAID_OFF loan answers 422 LOAN_CLOSED_FOR_PAYMENTS"
- "C23: a paidAt in the future answers 400 VALIDATION_FAILED on paidAt"
- "C24: an unknown payment answers 404 NOT_FOUND and writes nothing"
- "C24: an id that is not a UUID answers 400 VALIDATION_FAILED"
- "C24: a body with any key answers 400 VALIDATION_FAILED and writes nothing"

Ficam, por serem únicos: "C18: confirming twice ... allocates once" (corrida de dupla confirmação), "C19: accepts If-Match with quotes", "C21: a loan closed meanwhile ... with the successor", "C22: paidAt before the disbursement" (confere o campo `["paidAt"]`) e "C24: a request with no body at all is accepted".
Cobertura: `payments.controller.ts` e `payments-service.ts` seguem cobertos pelas recusas de confirm-refusals, que ficam.
Dúvida: "C12 (A9): the loan.paid_off audit row carries the before and after status and version" é parcialmente redundante com o C12 da mudança de status. Deixei ficar por ser dinheiro/auditoria.

### apps/api/src/payments/http/payments-create.http.test.ts — TRIM — casos 25, remover 9
Motivo: o registro sem alocação nem outbox (RN-R01, C3–C4), o teto (C11), a recuperação de WRITTEN_OFF (C8), a idempotência (C17–C18) e o corpo malformado (C14–C15, a única cobertura do zod) protegem dinheiro e integridade; ficam. Saem as repetições do mesmo ramo e as asserções triviais.
Remover:
- "C5 (A5): the response has no allocation and carries the loan status" (C1 e C3 já cobrem)
- "C6 (A1): the method %s is accepted with no receipt", linhas PIX, BOLETO e CASH (é só o enum do zod; fica BANK_TRANSFER)
- "C12 (A11): a %s loan answers 422 LOAN_CLOSED_FOR_PAYMENTS and writes nothing", linhas RENEWED, RENEGOTIATED e CANCELLED (fica PAID_OFF)
- "C12 (A11): a %s loan with a successor carries successorLoanId", linha RENEGOTIATED (fica RENEWED)
- "C16 (A13): a refused request leaves the four tables as they were, whatever the reason" (só repete o `expectNothingWritten` que cada recusa já usa)

Cobertura: nada descoberto. Cada ramo de recusa mantém uma linha, e o zod do corpo segue em C14/C15.
Dúvida: "C17 (A14): different keys create different payments" é trivial, mas é idempotência; deixei ficar.

### apps/api/src/payments/http/payments-discount.http.test.ts — KEEP — casos 14, remover 0
Motivo: o desconto na quitação (RFC-007/ADR-0024) é todo dinheiro: ordem (juros mais novos primeiro, depois encargos), teto exato (D-03 e D-05 são bordas diferentes, 22500 vs 22501), exigência de quitação, saldo alterado entre registro e confirmação, estorno, CHECK do banco contra desconto no PORTAL, idempotência e auditoria.
Cobertura: é a única cobertura HTTP do desconto no fluxo de pagamento.
Dúvida: "D-11: bad shapes are 400" é zod, mas é a única validação desses campos. "the payments list and the pending queue show the discount" é o único teste do desconto nas listas, então fica.

### apps/api/src/payments/http/payments-idempotency.http.test.ts — TRIM — casos 3 (5 com as linhas), remover 1
Motivo: a chave reaproveitada com outro pedido devolve 409 `IDEMPOTENCY_KEY_REUSED` e não grava nada (fix `f92ad8d`), e a corrida perdida é integridade. O replay idêntico repete o C17 de `payments-create`.
Remover:
- "an identical replay still answers 201 with the same payment" (duplica "C17 (A14): the same key returns the same payment and creates one row and one audit row", que fica)

Cobertura: nada descoberto.
Dúvida: o teste da corrida perdida usa `vi.spyOn(paymentRepository, ...)`. É mock, mas confere comportamento observável (409 mais a chave única no banco). Fica.

### apps/api/src/payments/http/payments-list.http.test.ts — TRIM — casos 18, remover 2
Motivo: a lista não mexe em dinheiro. Os filtros por nome (acento, `%` e `_` literais no LIKE, RF-220) e a paginação por cursor protegem correção e segurança de consulta; ficam. Saem duplicatas diretas.
Remover:
- "C19 (A15): an empty list is 200 with no items and no cursor" (duplica "C22: nome sem resultado devolve items vazio e nextCursor nulo com status 200")
- "C21 (A15): a page of one item at a time visits every payment once, in the same order" (duplica o teste do cursor em páginas na lista mista)

Cobertura: nada descoberto.
Dúvida: "C20: PENDING_REVIEW goes from the oldest to the newest, ties by id" e "C20: the other statuses go from the newest to the oldest, ties by id descending" parecem repetir as linhas do `it.each` "C19: status=%s keeps only that status". Não removi: o desempate por id só se prova com os dados desse teste.

### apps/api/src/payments/http/payments-open-ended.http.test.ts — KEEP — casos 12, remover 0
Motivo: é a única cobertura HTTP de ponta a ponta de "Juros mensais com reforço" (INTEREST_ONLY): prévia, confirmação, escrita da parcela seguinte antes de alocar, estorno do reforço, bloqueio do estorno por parcela posterior e quitação. É dinheiro.
Cobertura: `application/open-ended-picture.test.ts` não repete isso, porque testa a montagem do quadro sem HTTP.
Dúvida: as prévias 1 e 2 são parecidas, mas cobrem ramos diferentes (sem reforço e com excedente). Ficam.

### apps/api/src/payments/http/payments-portal.http.test.ts — KEEP — casos 4, remover 0
Motivo: conferência de pagamento vindo do PORTAL (confirmar, rejeitar e estornar com `created_by` nulo, txid exposto e ator de auditoria ADMIN). É segurança e auditoria.
Dúvida: "A1: GET /payments returns channel and txid, null txid for ADMIN payments" é eco de campo, mas é o único teste do txid na listagem. Fica.

### apps/api/src/payments/http/payments-reject.http.test.ts — TRIM — casos 17, remover 5
Motivo: rejeitar não mexe em dinheiro (sem alocação nem outbox, valores do empréstimo iguais, sai da fila) e o C16 ("estornar um REJECTED") é único. Saem as repetições.
Remover:
- "C5 (A2): the payment keeps the loan number and the person name in the list" (eco; está no teste da lista "C22: each item carries the loan number and the person name")
- "C10 (A5): a %s payment answers 409 PAYMENT_NOT_PENDING and writes nothing", linhas REVERSED e REJECTED (fica CONFIRMED; o C11 já cobre "rejecting twice", que é a linha REJECTED)
- "C13 ...: a %s reason answers 400 VALIDATION_FAILED on reason and writes nothing", linha "not a text" (ficam missing, empty, blank e above 500)
- "C15 (A6): an id that is not a UUID answers 400 VALIDATION_FAILED" (mesma pipe de id que confirm-refusals cobre)

Cobertura: nada descoberto.
Dúvida: "C2 (A1): stores rejected_at, rejected_by, rejection_reason and version + 1" parece repetir o C1 e o `payments-actor` C3. Fica, porque confere a coluna `rejection_reason` no banco.

### apps/api/src/payments/http/payments-reverse.http.test.ts — TRIM — casos 25, remover 9
Motivo: o estorno é dinheiro e é o núcleo. Fica o que protege RN-R07 (alocações marcadas com `reversed_at`, nunca apagadas), o saldo voltando como se nada tivesse acontecido, o estorno de pagamento que não é o último, PaymentReversed, o rollback, a reabertura de PAID_OFF (LoanReopened, auditoria, caso em que só havia encargos) e o bloqueio por sucessor. Saem as recusas duplicadas.
Remover:
- "C9 (A7): nothing is published when the refused reversal ..., and the confirmation events stay alone" (o `expectNothingWritten` das recusas já prova isso)
- "C14 (A12): after the block the payment is still CONFIRMED with its allocations open and no event" (repete o `expectNothingWritten` do C13)
- "C15 (A13): a %s payment answers 409 PAYMENT_NOT_CONFIRMED and writes nothing", linhas REVERSED e REJECTED (ficam PENDING_REVIEW; "C16 reversing twice" cobre REVERSED e `payments-reject` C16 cobre REJECTED)
- "C17 (A14): If-Match %s answers 409 VERSION_CONFLICT and writes nothing", linhas 7 e "abc" (ficam 1 e null)
- "C18 (A15): a %s reason answers 400 VALIDATION_FAILED on reason and writes nothing", linha "not a text"
- "C19 (A16): an id that is not a UUID answers 400 VALIDATION_FAILED"
- "C20 (A17): the refusals leave GET /loans/{id} identical" (subsumido pelo `expectNothingWritten`)

Cobertura: nada descoberto.
Dúvida: "C2 (A1): stores reversed_at, reversed_by, reversal_reason (trimmed)" fica. O trim do motivo só se prova aqui.

### apps/api/src/payments/http/pix-receiver.http.test.ts — KEEP — casos 10, remover 0
Motivo: chave Pix única de recebimento do sistema (E18-F07, ADR-0020). Cobre acesso (401), versão otimista (If-Match), concorrência (um 200 e um 409), chave inválida sem eco da chave, auditoria sem a chave em claro e forma canônica. É segurança e integridade.
Cobertura: `application/pix-receiver-service.test.ts` (2 casos com mock) repete a corrida de salvamento. O HTTP com Pglite real é o mais forte; o candidato a sair é o do service (área do outro agente).

### apps/api/src/payments/http/portal-pix-prepayment.http.test.ts — TRIM — casos 14, remover 2
Motivo: faixa do reforço (de R$ 0,01 até a quitação do dia), cobrança do valor pedido, aviso gravado como PREPAYMENT e cotação do portal protegem dinheiro; ficam.
Remover:
- "answers 400 for another option carrying an amount" (duplica `portal-pix` "rejects an invalid option and a body that carries an amount")
- "an unexpected failure of the quote is not disguised as a business error" (mock com `vi.spyOn(openEndedView, "portalPrepaymentQuoteOf")` lançando erro. Só cobre o ramo defensivo do 500)

Cobertura: a remoção do segundo pode deixar o ramo de `catch` do controller/serviço de cotação sem cobertura. Conferir antes de remover quando o limite de 100% estiver ligado nesse arquivo.
Dúvida: o segundo é remoção condicional à cobertura. Em caso de dúvida, fica.

### apps/api/src/payments/http/portal-pix.http.test.ts — TRIM — casos 33, remover 1
Motivo: é o fluxo do portal de ponta a ponta e é segurança e dinheiro. Cobre isolamento entre clientes (404 igual para id alheio, desconhecido e malformado), BR Code no servidor, idempotência e concorrência da cobrança e do aviso, limite diário de 3 avisos (429), expiração, chave do sistema sem vazar, auditoria CLIENT e igualdade entre o valor oferecido e a prévia de alocação. Quase tudo é único.
Remover:
- "charges every contract to the same key, whatever its account" (a chave do sistema já é conferida em "ignores a person's Pix key still linked to the account" e no teste principal)

Cobertura: nada descoberto.
Dúvida: as linhas CONFIRMED/REJECTED/REVERSED de "answers 409 when repeating a notice already %s" são o mesmo ramo. Deixei por ser dinheiro. "is idempotent while the payment is in review" é quase subsumido pelo teste concorrente. Fica.

## Observações do lote

- **Padrão de redundância:** as recusas transversais aparecem de 3 a 5 vezes (preview, create, confirm, reject, reverse). A cópia forte é `payments-confirm-refusals` (snapshot de 8 tabelas). Os outros arquivos usam `expectNothingWritten` em 4 tabelas. As linhas de `it.each` que variam só o status do empréstimo (PAID_OFF/RENEWED/RENEGOTIATED/CANCELLED) exercitam o mesmo `if`.
- **Zod sem teste próprio:** os schemas de pagamento não têm testes em `packages/schemas`; só o HTTP os cobre. Por isso não propus tirar todos os casos de corpo malformado, só os que repetem o mesmo ramo (ex.: "not a text" duplicado entre reject e reverse).
- **Mock:** só dois testes do lote dependem de mock: o spy do repositório (idempotência, corrida perdida, mantido) e o spy de `portalPrepaymentQuoteOf` (prepayment, candidato a sair).
- **Entre camadas (para o outro agente):** `application/portal-pix-service.test.ts` (as 5 linhas "lists the prepayment range", "charges the amount the person asked for", "answers 422 for an amount of %i cents", "answers 422 PIX_CHARGE_UNAVAILABLE for a prepayment without an amount", "notifies the payment as PREPAYMENT") repete `portal-pix-prepayment.http.test.ts` com mock. Se alguém tiver que sair, é o do service. O `pix-receiver-service.test.ts` (2 casos de corrida com mock) repete a corrida do HTTP. Não li `confirm-concurrency.test.ts` e `create-locks-loan.test.ts` a fundo; pelo nome cobrem o travamento do empréstimo, que o HTTP só toca por efeito.
- **Nomes "E11-F0x, A<n>/C<n>"** vêm do harness antigo. Não trazem risco, mas ao remover, apagar também os comentários de cenário que citam o caso removido.
- **Código de produção morto:** não encontrei. Não rodei a suíte nem medi cobertura (somente leitura). Quem aplicar as remoções deve rodar `pnpm --filter api test --coverage` nos arquivos do lote para confirmar o 100% do limite.

---

# Lote 6 — apps/api/src/payments (domain, application, infra, public)

Totais: arquivos 25 (KEEP 9 / TRIM 14 / REMOVE 2); casos 144 → remover 61 (42%)

Contagem: `it.each` conta como 1 declaração (como em lote-6.txt). Em portal-notice-repository e pix-charges há remoção parcial de linhas de `it.each` (não somadas além da declaração).
Cobertura: o vitest da api exige 100% (lines/branches/functions/statements). Várias remoções abaixo deixam ramos defensivos/mortos sem cobertura. Cada arquivo diz quais. Antes de aplicar, o dono deve decidir: apagar/simplificar o ramo morto no código de produção (recomendado) ou aceitar a queda de cobertura.
Critério de dinheiro: na dúvida, mantido.

---

### apps/api/src/payments/application/confirm-concurrency.test.ts — KEEP — casos 2, remover 0
Motivo: dinheiro. Confirmações simultâneas não podem passar do saldo (PAYMENT_EXCEEDS_BALANCE) nem alocar parcela acima do valor. O 2º caso é parcialmente redundante com o 1º, mas verifica outro invariante.
Remover: —
Cobertura: não é a única fonte de cobertura, mas guarda invariante de dinheiro.
Dúvida: PGlite tem 1 conexão, então a concorrência é serializada; o teste prova o invariante lógico, não corrida real.

### apps/api/src/payments/application/create-locks-loan.test.ts — KEEP — casos 1, remover 0
Motivo: spy em `loadLoanForPayment` exigindo `forUpdate===true` (ADR-0022). É teste de spy, mas é a única guarda do lock, porque o PGlite não reproduz a corrida.
Remover: —
Cobertura: nenhuma dependência relevante.
Dúvida: sim, é teste com mock/spy. Mantido por proteger lock em fluxo de dinheiro.

### apps/api/src/payments/application/open-ended-picture.test.ts — KEEP — casos 5, remover 0
Motivo: dinheiro. `openEndedPictureOf` (pendente-1/pendente-2, baixado, quitação antecipada) é lógica de saldo.
Remover: —
Cobertura: cobre ramos de open-ended-picture.ts.
Dúvida: o caso "returns the stored installments and zero unscheduled principal outside the monthly-interest type" é coberto indiretamente por quase todo teste http de parcela. É barato e dá o ramo "não open-ended"; mantido.

### apps/api/src/payments/application/payment-views.test.ts — TRIM — casos 2, remover 1
Motivo: o caso de `toListItem` com número de empréstimo/nome ausente é asserção trivial. O caso de `lookedUp` (INTERNAL_ERROR) existe só para cobrir um ramo defensivo.
Remover: "toListItem fails when the loan number or the person name is missing" (ver nome exato no arquivo; é o 2º `it`).
Cobertura: mantendo o caso 1, o `throw` de `lookedUp` segue coberto. Se o caso 1 também for removido, esse `throw` fica descoberto (candidato a simplificar).
Dúvida: baixa.

### apps/api/src/payments/application/pix-receiver-service.test.ts — KEEP — casos 2, remover 0
Motivo: testes com banco-mock da corrida 409 VERSION_CONFLICT no destino do Pix (para onde vai o dinheiro). Os ramos nulos só são alcançáveis aqui (http no PGlite é serial).
Remover: —
Cobertura: única cobertura dos ramos de corrida do serviço.
Dúvida: sim, mock-test mantido por cobertura de ramo defensivo em área de dinheiro.

### apps/api/src/payments/application/portal-pix-service.test.ts — TRIM — casos 13, remover 11
Motivo: teste com mocks criado pelo commit f856f0e ("Close the E18 test coverage gaps"). A maioria duplica os http portal-pix / portal-pix-prepayment ou cobre ramos inalcançáveis (pix_charges e payments nunca são apagados no código de produção; a linha é lida com FOR UPDATE).
Remover (exatos):
- "charges to the system receiving key and records its version" (coberto pelos http E18-F07)
- "lets an unexpected provider error through" (rethrow em `build()`)
- "answers 404 when the charge vanishes before the lock" (inalcançável)
- "answers 409 when the linked payment cannot be found" (inalcançável: FK e sem delete)
- "fails, without audit, when the charge was linked by another transaction" (inalcançável com FOR UPDATE)
- "lists the prepayment range from one cent to today's payoff" (dup de http portal-pix-prepayment "lists the reinforcement range...")
- "lists no prepayment range outside the monthly-interest type" (dup dos http de parcela)
- "charges the amount the person asked for" (dup de http "charges exactly the amount...")
- it.each [0, 490001] "answers 422 for an amount of %i cents, without calling the provider" (http it.each([0, 550001]) cobre a regra)
- "answers 422 PIX_CHARGE_UNAVAILABLE for a prepayment without an amount" (http responde 400 via zod; o ramo do serviço é defensivo)
- "notifies the payment as PREPAYMENT" (dup de http)
Manter: "returns the stored charge, without audit, when another request wrote it first" (único teste do ramo `stored.id !== id`, corrida real) e "turns the pending notice conflict into 409 and lets another insert error through" (defensivo, dúvida).
Cobertura: fica descoberto em portal-pix-service.ts: rethrow em `build`; `if (charge === null) throw notFound()` após o lock; `payment?.status` nulo; `throw new Error("pix charge was linked by another transaction")`; `requested === undefined` em `chosenOption`. São ramos mortos ou defensivos. Recomendo apagar/simplificar no código de produção.
Dúvida: o último "turns the pending notice conflict into 409..." é defensivo; o http "answers 409 (not 500) for two concurrent notices" cobre a intenção pelo pre-check. Mantido por dúvida.

### apps/api/src/payments/domain/br-code.test.ts — KEEP — casos 12, remover 0
Motivo: dinheiro. Vetores CRC16, ordem de campos, formato do valor, regras A3 (acento/limite), recusas A4, property test. BR Code errado faz o cliente pagar errado.
Remover: —
Cobertura: cobre br-code.ts.
Dúvida: itens opcionais de baixíssima prioridade: "A4: the error is typed with a code" (o serviço usa instanceof, não `.code`) e as linhas `[0,-1,1.5,NaN]` do it.each. Não recomendo remover.

### apps/api/src/payments/domain/pix-options.test.ts — KEEP — casos 6, remover 0
Motivo: dinheiro. Valores das opções, ordem, OVERDUE_TOTAL com 2+ vencidas.
Remover: —
Cobertura: cobre pix-options.ts.
Dúvida: nenhuma.

### apps/api/src/payments/domain/pix-provider.test.ts — TRIM — casos 2, remover 1
Motivo: o caso "rejects when the data is invalid" duplica as recusas A4 de br-code.test.ts.
Remover: "rejects when the data is invalid".
Cobertura: pix-provider.ts só delega a `buildBrCode`; a rejeição vem de br-code (não verificado por execução, só por leitura).
Dúvida: baixa.

### apps/api/src/payments/domain/txid.test.ts — KEEP — casos 2, remover 0
Motivo: formato do txid (identificador conciliador do Pix) e recusas. Pequeno.
Remover: —
Cobertura: cobre txid.ts.
Dúvida: o it.each de 5 inválidos poderia ser enxugado, mas é barato.

### apps/api/src/payments/infra/payment-allocations.test.ts — TRIM — casos 5, remover 3
Motivo: snapshot exato de colunas/índices (frágil) e default trivial. Restam as constraints (centavos negativos, FK).
Remover: "has exactly the columns of RFC-005 §5"; "starts not reversed, with created_at filled"; "has the indexes of RFC-005 §5".
Cobertura: schema não depende desses testes (infra/schema.ts é excluído da cobertura).
Dúvida: nenhuma.

### apps/api/src/payments/infra/payment-repository.test.ts — REMOVE — casos 10, remover 10
Motivo: arquivo inteiro. Cinco casos de banco falso ("no row" em insert/confirm/reject/reverse, findPaymentById nulo) só cobrem ramos inalcançáveis. Os 5 casos de `selectPaymentPage` (filtro por nome da pessoa) estão totalmente duplicados em http payments-list.http.test.ts ("filtro por nome da pessoa": nome, literais %/_, sem resultado, combinação com status/loanId/limit/cursor).
Remover: arquivo inteiro.
Cobertura: ficam descobertos em payment-repository.ts os 4 `throw new Error("... returned no row")` e o `?? null` de `findPaymentById`. Ramos mortos/defensivos; simplificar no código de produção.
Dúvida: baixa. Antes de apagar, conferir que payments-list.http.test.ts continua com os 5 cenários do filtro (lote 5).

### apps/api/src/payments/infra/payments-status.test.ts — REMOVE — casos 4, remover 4
Motivo: arquivo inteiro. "accepts status" duplica payments.test.ts e os fluxos http. O snapshot de colunas é frágil. O caso de rejeição armazenada duplica http payments-reject (C2).
Remover: arquivo inteiro. As recusas de status (PAID etc.) permanecem em payments.test.ts (linha `status = PAID`).
Cobertura: nenhuma dependência.
Dúvida: nenhuma.

### apps/api/src/payments/infra/payments.test.ts — TRIM — casos 8, remover 5
Motivo: snapshots de colunas/índices e defaults triviais; os it.each de "accepts" só repetem o enum.
Remover: "has exactly the columns of RFC-005 §5"; "fills is_recovery, version and the instants by default"; it.each "accepts the method %s"; it.each "accepts the status %s"; "has the indexes of RFC-005 §5".
Manter: "refuses $field = $value" (amount_cents 0, method CARD, channel WEB, status PAID); "refuses a repeated pix_end_to_end_id and accepts many payments without one"; "refuses a repeated idempotency_key" (guarda de duplicidade de pagamento, dinheiro).
Cobertura: nenhuma dependência.
Dúvida: as checks de discount/kind/created_by_channel do schema parecem sem teste aqui; podem estar cobertas por http de desconto (não verificado). Se não estiverem, vale incluir em outro lote em vez de manter snapshots.

### apps/api/src/payments/infra/pix-charge-repository.test.ts — TRIM — casos 13, remover 7
Motivo: casos duplicados entre si, de fake-DB ou de caminho feliz já exercido pelos http.
Remover: "finds no charge of the day when none exists"; "inserts a charge and finds it by day and by id"; "A4: concurrent inserts of the same charge return a single row" (igual ao "repeated insert"; PGlite serializa); "keeps one charge per version of the receiving key (ADR-0020)"; "reads by id with FOR UPDATE inside a transaction"; "fails when neither the insert nor the reread returns the charge"; "counts zero notices when the count returns no row".
Manter: "does not find the charge of another day, option, amount, account or receiving key"; "A4: a repeated insert returns the stored charge, not the new one"; "still fails on a txid collision of a different charge"; "links the charge to a payment once"; "A4: a linked charge is not reused; the same key gives a new charge" (regressão real do fix 2330141); "A2: counts the portal notices of the person on the day, only linked charges".
Cobertura: ficam descobertos em pix-charge-repository.ts "insert returned no row" e `rows[0]?.total ?? 0`. Ramos defensivos.
Dúvida: "does not find the charge of another day, option, amount, account or receiving key": os filtros de conta/data de `sameDay` talvez não estejam cobertos por http. Mantido.

### apps/api/src/payments/infra/pix-charges.test.ts — TRIM — casos 14, remover 7
Motivo: snapshot de colunas/índices, it.each defasado (falta PREPAYMENT) e duplicações com payments.test.ts e portal-notice-repository.test.ts.
Remover: "A1: has exactly the columns of pix_charges"; "A1: has the indexes of pix_charges"; it.each "A1: accepts the option %s"; "A1/A2: still accepts ADMIN payments with created_by (existing rows stay valid)"; "A1: accepts PORTAL with a null created_by and a null created_by is not NOT NULL anymore"; "A1: refuses an unknown channel" (dup de payments.test, channel WEB); "A1: allows one PENDING_REVIEW PORTAL payment per loan, refuses a second" (dup de portal-notice-repository "recognizes the conflict...").
Manter: teste de ausência de FK para outros módulos, só payment_id (ADR-0002); it.each "refuses pix_charges.$field = $value" (opcionalmente tirar a linha `-1`); unique do txid; unique da tupla de dedupe; vínculo com payment; "refuses PORTAL with created_by filled and ADMIN with created_by null"; "the partial index ignores other statuses, other channels and other loans".
Cobertura: schema excluído da cobertura; sem dependência.
Dúvida: baixa.

### apps/api/src/payments/infra/pix-receiver-repository.test.ts — TRIM — casos 3, remover 1
Motivo: "finds nothing while no key was saved" é coberto pelo http GET com versão 0.
Remover: "finds nothing while no key was saved".
Manter: "inserts the first key at version 1 and refuses a second insert"; "updates only from the expected version and raises it by one" (lock otimista da chave que recebe o dinheiro).
Cobertura: o ramo `null` do find continua coberto pelo http.
Dúvida: baixa.

### apps/api/src/payments/infra/pix-receiver.test.ts — TRIM — casos 6, remover 4
Motivo: snapshots de colunas/índices; "refuses a row outside the singleton" e "refuses an unknown key type" repetem o que "holds a single row" e o zod/http já provam.
Remover: "has exactly the columns of pix_receiver..."; "has the indexes of pix_receiver"; "refuses a row outside the singleton"; "refuses an unknown key type".
Manter: "holds a single row: a second one is refused"; it.each "accepts the key type %s".
Cobertura: sem dependência.
Dúvida: o it.each "accepts the key type %s" protege contra divergência entre a check do banco e o enum do zod. Mantido por dúvida.

### apps/api/src/payments/infra/portal-notice-repository.test.ts — TRIM — casos 4, remover 1 (+7 linhas de it.each)
Motivo: um caso de banco falso e 8 linhas de it.each onde só uma diz algo novo.
Remover: "fails when the insert returns no row"; no it.each "is not a conflict: %s", 7 das 8 linhas (manter só "another code").
Manter: "recognizes the conflict of a second pending notice of the same loan"; "does not take another unique violation for a pending notice conflict".
Cobertura: ramos do type-guard `isPendingNoticeConflict` e o "insert returned no row" ficam descobertos; sugiro simplificar o guard.
Dúvida: baixa.

### apps/api/src/payments/public/confirmed-allocations-many.test.ts — KEEP — casos 2, remover 0
Motivo: dinheiro. Agrupa por empréstimo; o retorno antecipado de lista vazia evita `inArray` vazio.
Remover: —
Cobertura: cobre o early return.
Dúvida: nenhuma.

### apps/api/src/payments/public/confirmed-allocations.test.ts — TRIM — casos 7, remover 2
Motivo: dinheiro, então corte conservador. C8 é subconjunto de C11 e C10 é subconjunto de C13.
Remover: "C8: sums the allocations of a CONFIRMED payment by component"; "C10: ignores a REVERSED payment and an allocation with reversed_at".
Manter: C9, C11, C12, C13 e "D-13: a DISCOUNT row stays out of the cash sums...".
Cobertura: os ramos continuam cobertos por C11/C13.
Dúvida: baixa. Se quiserem zero risco em dinheiro, manter o arquivo inteiro; o ganho é pequeno.

### apps/api/src/payments/public/discounts-granted.test.ts — TRIM — casos 2, remover 1
Motivo: "is zero when no payment carries a discount" é trivial; o http treasury-summary D-14 também confere desconto zero em outro mês.
Remover: "is zero when no payment carries a discount".
Manter: "sums only the CONFIRMED discounts paid inside the interval" (limites de data/status).
Cobertura: o `coalesce(sum, 0)` é SQL; o caso de intervalo cobre o ramo JS.
Dúvida: baixa.

### apps/api/src/payments/public/loan-payment-activity.test.ts — KEEP — casos 2, remover 0
Motivo: integridade de dados. Guarda da ADR-0022 (edição de contrato ativo): conta pagamentos em qualquer status e cobranças Pix por empréstimo.
Remover: —
Cobertura: usado por loans-service (lending).
Dúvida: nenhuma.

### apps/api/src/payments/public/loan-payments.test.ts — TRIM — casos 9, remover 1
Motivo: leitura do portal (só CONFIRMED não estornado, ordem, sem vazar ids). É privacidade/isolamento, então mantido quase todo.
Remover: "C18: keeps every payment method" (trivial).
Manter: o restante, inclusive "C16: returns a loan with no payment as an empty list", "C17: a REVERSED payment never shows" e "C17: a CONFIRMED payment with reversed_at set never shows" (casos distintos), e "C18: no payment id, account id or Pix id comes out".
Cobertura: sem dependência.
Dúvida: o caso de lista vazia é trivial, mas o http do portal pode cobri-lo; mantido por conservadorismo.

### apps/api/src/payments/public/pending-payments.test.ts — TRIM — casos 8, remover 2
Motivo: dois casos testam detalhes de implementação e não comportamento.
Remover: "C27 (A19): returns plain objects, not Drizzle rows"; "C27 (A19): is a pure read: nothing is written".
Manter: C23 (ambos), C24, C25, C26 e o contrato de chaves de C27.
Cobertura: sem dependência.
Dúvida: C26 ("the default limit is 50 and the largest is 200") em parte testa constante e semeia 205 linhas (pesado), mas também verifica o clamp; mantido. O contrato de chaves de C27 (`Object.keys`) é um pouco frágil, mas é consumido pelo dashboard (E13).

---

## Observações do lote

1. Padrão dominante a cortar: testes de snapshot de tabela (colunas/índices exatos), em payments, payment-allocations, pix-charges, pix-receiver e payments-status (cerca de 14 casos). Quebram a cada migração e não protegem comportamento. Manter só as constraints (check, unique, FK).
2. Testes de "banco que devolve zero linhas" e mocks de corrida (payment-repository, pix-charge-repository, portal-notice-repository, portal-pix-service, payment-views) existem para fechar 100% de cobertura, não por defeito real. O commit f856f0e ("Close the E18 test coverage gaps") é desse tipo, não uma regressão. Removê-los deixa cerca de 12 ramos defensivos/mortos descobertos (lista em cada arquivo). Recomendação: apagar ou simplificar esses ramos no código de produção (por exemplo `if (x === undefined) throw` onde a linha é garantida por FK/FOR UPDATE), em vez de manter teste só para eles. pix_charges e payments nunca são apagados no código de produção (único `.delete(` é de `installments`).
3. Regressões reais a preservar: "A4: a linked charge is not reused; the same key gives a new charge" (fix 2330141). Os fixes f92ad8d (reuso da idempotency key) e 4b41995 (versão do pagamento na lista) vivem em http (lote 5).
4. Duplicidade entre camadas: portal-pix-service.test.ts e payment-repository.test.ts (selectPaymentPage) duplicam http (portal-pix, portal-pix-prepayment, payments-list). Os testes de http são os que ficam, por exercitarem o fluxo completo.
5. Dinheiro mantido integralmente: confirm-concurrency, open-ended-picture, br-code, pix-options, txid, confirmed-allocations (C9, C11–C13, D-13), confirmed-allocations-many, loan-payment-activity, recusas de payments.test (amount, método, canal, status, e2e id, idempotency key).
6. Limitação: PGlite tem uma só conexão. Os testes "concorrentes" (confirm-concurrency, "A4: concurrent inserts...") são serializados e não provam corrida real. Os que ficam provam o invariante lógico; create-locks-loan guarda o lock por spy.
7. Nenhum teste foi executado; a análise foi só por leitura de código e testes (somente leitura no projeto). As contagens de remoção dos arquivos com `it.each` são aproximadas (declarações, não linhas de tabela).

---

# Lote 7 — apps/api people + treasury (todas as camadas)

Totais: arquivos 38 (KEEP 10 / TRIM 23 / REMOVE 5); casos 303 → remover 81 (27%)
- "Casos" = contagem do lote-7.txt (cada `it(` e cada `it.each(` valem 1). "Remover" conta declarações removidas por inteiro; **além disso**, ~85 linhas de tabelas `it.each` são cortadas dentro de testes que ficam (ver cada arquivo; people ≈71, treasury ≈14).
- people: 18 arquivos (KEEP 2 / TRIM 13 / REMOVE 3), 190 casos → remover 57. treasury: 20 arquivos (KEEP 8 / TRIM 10 / REMOVE 2), 113 casos → remover 24.
- Nada foi executado; só leitura. Contagens de cobertura abaixo vêm de leitura de código (não de rodar `--coverage`): conferir com o gate depois de aplicar.

---------------------------------------------------------------------------
# PEOPLE
---------------------------------------------------------------------------

### apps/api/src/people/application/coringa.test.ts — KEEP — casos 4, remover 0
Motivo: lógica real do caminho B (CPF coringa com DV válido, rejeita sequências repetidas, retentativa/desistência do `freeCoringaCpf`) e o e-mail coringa `.invalid` passando no zod do `createPersonRequest`.
Remover: nada.
Cobertura: protege `coringa.ts`; sem outro teste que exerça o retry.

### apps/api/src/people/application/update-race.test.ts — REMOVE — casos 2, remover 2
Motivo: stub sem banco que só fecha o ramo defensivo `update === null` de `updateAddress` e `updatePixKey` (o registro sumiu entre ler e atualizar). Critério "existe só para fechar cobertura de ramo defensivo".
Remover: arquivo inteiro.
Cobertura: os 2 ramos `update === null` em `address-service.ts` e `pix-key-service.ts` ficam descobertos (também caem os equivalentes de `defensive-branches.test.ts`, que seriam removidos). Código não é morto, mas só alcançável por corrida real.
Dúvida: é o jeito mais barato de manter 100% nesses ramos. Se o dono não quiser baixar o limiar nem simplificar o código, manter só este arquivo e remover o resto da família defensiva (ver Observações).

### apps/api/src/people/domain/fold-text.test.ts — TRIM — casos 3, remover 2
Motivo: o único teste útil é o de acentos/caixa; os outros são trivialidade (pontuação/dígitos) e o escape de LIKE, já provado em SQL real por person-lookup C23.
Remover:
- "keeps digits, punctuation and plain text"
- "escapes the like wildcards and the backslash"
Cobertura: `fold-text.ts` continua coberto pelo teste de acentos e pelos testes de busca (http/infra).

### apps/api/src/people/http/people.http.test.ts — TRIM — casos 33, remover 1 (+17 linhas de tabela)
Motivo: boa integração POST/GET/PATCH (CPF duplicado, indicador, caminho B, busca, paginação, ficha, versão otimista). O excesso é validação campo a campo que o zod de `packages/schemas` (`api/people/people.test.ts`, `api.test.ts`) já testa.
Remover:
- "C10 (A10): sucesso não devolve ETag" (trivial)
- `it.each(invalidCases)` ("C2 (A2): recusa %s…"): manter só 2 linhas ("CPF com dígitos verificadores inválidos" e "propriedade extra") para provar o mapeamento do pipe; cortar as outras 7
- `it.each(badLimits)` ("C7 (A7): limit=%j…"): manter 2 (ex.: `0` e `abc`); cortar 5
- `it.each(invalidPatches)` ("C9 …"): manter 2 ("cpf nulo" e "campo active"); cortar 5
Cobertura: nada descoberto (as linhas mantidas exercem os mesmos ramos do pipe). Manter "C2 CPF e telefone mascarados normalizados" (contrato E9-T04).

### apps/api/src/people/http/addresses.http.test.ts — TRIM — casos 29, remover 6 (+35 linhas de tabela)
Motivo: a lógica de endereço principal (C3–C6, C8–C10, exclusão, isolamento por pessoa) é regra de serviço real e fica. A tabela `invalid` (32 linhas) do POST e a `invalid()` (8) do PATCH são validação de campo, duplicada em `packages/schemas` (`api.test.ts`: addressSchema/create/update). Os `it.each` de id malformado/UUID v4 se repetem em POST/PATCH/DELETE (mesmo pipe de param).
Remover:
- "devolve complement aparado quando enviado"
- "aceita number como texto e apara espaços"
- "corpo nulo dá 400"
- "altera e apara complement"
- `it.each` "C12 (A5): id %s dá 400 no parâmetro" do PATCH (2 linhas)
- `it.each` "C12 (A5): id %s dá 400 no parâmetro" do DELETE (2 linhas)
- Tabela `invalid` do POST: manter 3 ("state minúsculo", "campo extra", "version"); cortar 29
- Tabela `invalid()` do PATCH: manter 2 ("campo extra", "version"); cortar 6
Cobertura: nada descoberto; o `it.each` de id de pessoa do POST fica como única prova do pipe de param.

### apps/api/src/people/http/pix-keys.http.test.ts — TRIM — casos 31, remover 5 (+19 linhas de tabela)
Motivo: DEF-018 (valor canônico por tipo) e a regra "chave repetida é aceita" são regressão/regra real e ficam; a lógica de principal é serviço real. Tabelas de validação (POST 14, PATCH 6) e param repetido 3 vezes duplicam `packages/schemas` (`pix-key.test.ts`, `pix-key-value.test.ts`, `api.test.ts`).
Remover:
- "corpo nulo dá 400"
- "DEF-018: type e value juntos inválidos dão 400 no schema" (puro schema; `pix-key-value.test.ts` cobre)
- `it.each` "C21 (A5): id de pessoa %s dá 400 no parâmetro" (POST)
- `it.each` "C21 (A5): id %s dá 400 no parâmetro" (PATCH)
- `it.each` "C21 (A5): id %s dá 400 no parâmetro" (DELETE)
- Tabela `invalid` do POST (C20): manter 3 ("type BANK", "campo extra", "version"); cortar 11
- `it.each` "C20 (A8)" do PATCH: manter 2 ("campo extra", "version"); cortar 4
- `it.each` "DEF-018: %s dá 400 apontando value…": manter 2 linhas ("CPF com DV errado", "e-mail sem domínio"); cortar 4
Cobertura: nada descoberto. Mantidos: C14 (as 5 linhas de tipo canônico), os 3 DEF-018 do PATCH (só type / só value), "chave repetida".

### apps/api/src/people/http/person-sheet.http.test.ts — TRIM — casos 12, remover 6
Motivo: mantém só o que a ficha tem de único (agregados, ordenação/desempate, indicado importado, fix d895dd5). O resto duplica people.http (C8) ou é mock/frágil.
Remover:
- "C6 (A6): ficha completa usa no máximo 4 consultas" e "C6 (A6): ficha sem relacionamentos usa no máximo 4 consultas" (espiona `client.query` filtrando SQL: frágil, acoplado à implementação)
- "C1 (A1): pessoa sem relacionamentos devolve a ficha vazia…" (dup de people.http C8 agregados vazios)
- "ficha traz e-mail, nascimento e observações quando preenchidos" (dup de people.http C8 opcionais; também dup de defensive-branches)
- "C5 (A5): UUID v7 inexistente dá 404 NOT_FOUND exato" (dup de people.http C8 404)
- "C4 (A4): pessoa inativa sem opcionais mantém active false e listas vazias" (baixo valor)
Manter: "ficha de pessoa importada sem CPF devolve cpf nulo" (fix d895dd5), C2, C3 (2), C4 indicado importado, C5 UUID v4/texto.
Cobertura: `person-sheet` fica coberto pelos testes mantidos.
Dúvida: o limite de 4 consultas protege contra N+1; se o dono quiser guardá-lo, só em um teste, não nos dois.

### apps/api/src/people/infra/addresses.test.ts — TRIM — casos 7, remover 2
Motivo: constraints reais (FK, CHECK state/postal_code, um principal) ficam. Snapshots de colunas/índices são frágeis e duplicam a migração.
Remover:
- "has exactly the columns of RFC-005 §3"
- "has the indexes of RFC-005 §3"
Cobertura: nenhuma (tabela é SQL).

### apps/api/src/people/infra/defensive-branches.test.ts — REMOVE — casos 8, remover 8
Motivo: família criada só para fechar 100%: ficha com birthDate (dup de person-sheet), busca só de pontuação (dup de person-list.fold), insert que não devolve linha (endereço/Pix), update null (dup de update-race), erros não-escrita passando intactos, pessoa removida entre escrita e leitura.
Remover: arquivo inteiro.
Cobertura: ficam descobertos `address-repository.ts` e `pix-key-repository.ts` ("insert returned no row"), `people.service.ts` (`get` null → NOT_FOUND após escrita, rethrow de erro não-cursor em `list`, passagem de `writeError`) e os `update === null` dos serviços (se update-race também sair). Código só alcançável com corrida/trigger: quase morto.
Dúvida: ver Observações (decisão do dono: baixar limiar ou simplificar o código defensivo).

### apps/api/src/people/infra/person-list.d5.test.ts — KEEP — casos 1, remover 0
Motivo: regressão DEF-005 (fix b903794): cursor usa `lower()` do Postgres (caso do sigma final). Só PGlite/SQL real prova.

### apps/api/src/people/infra/person-list.fold.test.ts — TRIM — casos 3, remover 2
Motivo: acento/sem acento duplicam people.http C6. "Só pontuação" é o lar único do ramo `digits === ""`.
Remover:
- "busca com acento acha o nome acentuado"
- "busca sem acento acha o nome acentuado"
Cobertura: mantém o ramo digits vazio (e remove-se a cópia em person-list.test.ts e defensive-branches).

### apps/api/src/people/infra/person-list.test.ts — TRIM — casos 10, remover 6
Motivo: ficam os cenários que só o SQL do repositório prova (CPF mascarado/prefixo/meio, desempate por id com nomes iguais, filtro active, cursor malformado). O resto repete people.http (GET).
Remover:
- "treats a search of only punctuation as a name search with no digits" (dup de person-list.fold)
- "C7 (A7): returns exactly the item with null cpf" (dup de people.http C5)
- "C8 (A8): empty database returns empty items and null nextCursor" (dup de people.http C5 banco vazio)
- "C11 (A10): search 'BIA' …"
- "C14 (A9, A13): pagination with limit 1 follows cursor through three pages…" (dup de people.http C7 + d5)
- "C17 (A16): search '529' …" (dup de people.http C6 '529')
Manter: C12, C13, C15, C19.
Cobertura: nada descoberto pelos mantidos.
Dúvida: `listPersons` só é chamado por `PeopleService.list` com `active: null` fixo; `active: false`/`true` nunca acontece em produção. C15 só existe para esse ramo → o parâmetro `active` é código morto (dono decide: remover o parâmetro e o C15, ou manter por intenção futura).

### apps/api/src/people/infra/person-repository.test.ts — TRIM — casos 5, remover 4
Motivo: inserção e CPF duplicado já passam pela pilha real em people.http (C1, C3, C4) e person-update; C4 só testa o mapeamento camelCase do drizzle (lib).
Remover:
- "C1 (A1): Maria only with name, cpf and phone gets defaults…"
- "C2 (A2): João with all fields and referredById of Ana…"
- "C3 (A3): Rui Filho with same cpf as Rui is rejected"
- "C4 (A4): Carla inserted by SQL is read with camelCase fields…"
Manter: "C5 (A4): unknown id returns null" (ramo `?? null` de `findPersonById`, só coberto aqui além de defensive-branches).
Cobertura: nenhuma perdida (o INSERT é exercido por people.http).

### apps/api/src/people/infra/person-update.test.ts — REMOVE — casos 5, remover 5
Motivo: UPDATED/NOT_FOUND/VERSION_CONFLICT/23505/limpeza de nulos já provados via PATCH em people.http (C9, C10, C11). `updatePerson` só é chamado por `PeopleService`.
Remover: arquivo inteiro.
Cobertura: `person-repository`/`updatePerson` seguem cobertos pelos PATCH http.
Dúvida (menor): a asserção `updated_at != old` não existe em outro teste.

### apps/api/src/people/infra/person-write-error.test.ts — TRIM — casos 10, remover 2
Motivo: os casos de guarda de tipo (null, string, objeto vazio, cause nula/não-objeto/sem code, constraint diferente) são puros, baratos e fecham ramos do `writeError` (cobertura). Os dois positivos sintéticos duplicam a pilha real.
Remover:
- "C5 (A5): duplicate CPF constraint gives DUPLICATE_CPF" (people.http C3/C11)
- "C5 (A5): foreign key violation on referred_by_id gives NOT_FOUND" (people.http C4)
Cobertura: ramos de retorno `DUPLICATE_CPF`/`NOT_FOUND` continuam cobertos por http. Dúvida: "C6 real self-reference error gives null" (usa PGlite real; manter).

### apps/api/src/people/infra/persons.test.ts — TRIM — casos 10, remover 2
Motivo: constraints reais (CPF só dígitos/único, telefone E.164, indicador FK, auto-indicação) ficam. Snapshots frágeis saem.
Remover:
- "has exactly the columns of RFC-005 §3"
- "has the indexes of RFC-005 §3"
Cobertura: nenhuma (SQL).

### apps/api/src/people/infra/pix-keys.test.ts — TRIM — casos 8, remover 3
Motivo: idem; mais o `it.each` "accepts type %s" duplica o C14 http (cria os 5 tipos).
Remover:
- "has exactly the columns of RFC-005 §3"
- "has the indexes of RFC-005 §3"
- `it.each` "accepts type %s" (5 linhas)
Manter o CHECK de tipo, FK de pessoa, "mesma chave aceita duas vezes", um principal.
Cobertura: nenhuma (SQL).

### apps/api/src/people/public/person-lookup.test.ts — TRIM — casos 9, remover 1
Motivo: porta pública usada por payments/lending/search/access; C23 (`%` e `_` literais) é a única guarda de `escapeLike` em SQL real.
Remover:
- "C24 (A15): nome sem resultado devolve lista vazia" (trivial)
Cobertura: nenhuma.
Dúvida: "C25: nao tem limite de quantidade de ids" (RF-220) mantido.

---------------------------------------------------------------------------
# TREASURY
---------------------------------------------------------------------------

### apps/api/src/treasury/application/account-statement-snapshot.test.ts — KEEP — casos 1, remover 0
Motivo: espiona `db.transaction` e confere `isolationLevel: "repeatable read"` (estilo mock), mas é a única guarda do fix e149bbf (extrato em snapshot REPEATABLE READ); o PGlite não reproduz a corrida.
Dúvida: é teste de "mock foi chamado"; mantido por dinheiro/integridade do saldo.

### apps/api/src/treasury/application/committed-shares.test.ts — KEEP — casos 4, remover 0
Motivo: aritmética pura de comprometido/disponível em bps; fix 7887f9c (nulos com caixa negativo). Dinheiro.

### apps/api/src/treasury/application/create-account-entry-race.test.ts — KEEP — casos 2, remover 0
Motivo: corrida de idempotência (devolve o lançamento vencedor, sem 2ª auditoria; 409 IDEMPOTENCY_KEY_REUSED) — fix b7d9744. Integridade/idempotência.

### apps/api/src/treasury/application/ledger-consumer.test.ts — TRIM — casos 22, remover 2 (+8 linhas de tabela)
Motivo: consumidor do outbox que gera o ledger (dinheiro): desembolso, pagamento por componente, estorno, desconto D-01/D-08, quitação antecipada, emenda, reprocessamento idempotente. Fica quase tudo. Sai o que é constante/validação duplicada de `packages/schemas` (`events/events.test.ts` já tem inválidos por evento e a soma das alocações RN-T03).
Remover:
- "C21 (A8): subscribes exactly to the loan disbursement events (ADR-0022) and the payment events" (constante/fiação; os testes de despacho provam as assinaturas)
- `it.each` "invalid %s payload fails only that event" (2 linhas: LoanDisbursementReversed principal 0, LoanAmended data) — dup de events.test.ts
- No `it.each(["LoanWrittenOff","LoanPaidOff","LoanReopened","InstallmentPaid","SomethingUnknown"])` manter só "LoanWrittenOff"; cortar 4 linhas
- No `it.each(invalid)` "C22 (A10): invalid %s payload (%s) fails only that event" manter só 1 linha (a de alocações que não somam amountCents); cortar 4
Cobertura: nada descoberto (o ramo de erro do consumidor segue exercido por 1 linha).

### apps/api/src/treasury/application/ledger-repository.test.ts — REMOVE — casos 2, remover 2
Motivo: caso 1 usa DB falso sem linhas ("o banco real nunca produz": defensivo); caso 2 (chave duplicada devolve o lançamento guardado, sem 2ª auditoria) duplica `create-account-entry-race.test.ts` caso 1 e os testes http de idempotência.
Remover: arquivo inteiro.
Cobertura: o `throw new Error("ledger entry insert returned no row")` em `ledger-repository.ts` fica descoberto (defensivo; caminho `onConflict` segue coberto pelo teste de corrida).
Dúvida: caso 2 é duplicata em camada mais baixa; se o dono preferir, mantê-lo.

### apps/api/src/treasury/application/monotonic-id.test.ts — TRIM — casos 3, remover 2
Motivo: só "ids crescentes mesmo com relógio parado" tem valor.
Remover:
- "follows a clock that moves forward"
- "uses the current clock by default"
Cobertura: o parâmetro padrão de `nextId()` é exercido por `createAccountEntry`; nada descoberto.

### apps/api/src/treasury/application/portfolio-figures-no-installments.test.ts — KEEP — casos 1, remover 0
Motivo: regressão E12 D7 (empréstimo ACTIVE sem parcelas conta zero em `portfolioFigures`).
Dúvida (só localização): testa função de lending dentro de treasury.

### apps/api/src/treasury/http/account-entries-idempotency.http.test.ts — TRIM — casos 4, remover 1
Motivo: fix b7d9744 (mesma chave com outra conta/corpo → 409; mesma chave e corpo → replay). Fica.
Remover:
- "a key of 100 characters is accepted and 101 answers 400" (limite de tamanho do cabeçalho: validação de constante; o "chave vazia" de account-entries.http já prova o pipe do cabeçalho)
Cobertura: nada.
Dúvida: se o limite de 100 for regra de negócio explícita, manter.

### apps/api/src/treasury/http/account-entries.http.test.ts — TRIM — casos 14, remover 1 (+6 linhas de tabela)
Motivo: lançamento manual (sinal do valor, auditoria, idempotência, data de Brasília, conta inativa/inexistente, saldo negativo permitido): dinheiro; fica quase tudo.
Remover:
- "C14: an account id that is not a UUID answers 400 VALIDATION_FAILED" (pipe de param; coberto em outros http)
- Na tabela `refused` (C15): cortar 6 linhas — "C10: a system type (REPAYMENT)", "C10: a system type (REVERSAL)", "C13: an adjustment with a blank justification", "C13: a zero adjustment", "C14: an unknown key", "C14: a date in another format" (zod `createAccountEntryRequest` em packages/schemas). Manter DISBURSEMENT, zero, fracionário, saque negativo, ajuste sem justificativa.
Cobertura: nada descoberto.

### apps/api/src/treasury/http/account-statement-cursor.http.test.ts — KEEP — casos 1, remover 0
Motivo: cursor bem formado que não pertence à conta (UUID inexistente e lançamento de outra conta) → 400. Acesso/isolamento entre contas.

### apps/api/src/treasury/http/account-statement.http.test.ts — TRIM — casos 17, remover 5
Motivo: extrato (saldo corrido, período, ordenação created_at desc — fix 79c73a7, paginação, totais) é núcleo e fica. A validação de query está em `packages/schemas/src/api/treasury/account-statement.test.ts` ("A8: …").
Remover:
- `it.each` "C9 (A8): from=%s gives 400" (3 linhas)
- "C9 (A8): an invalid to gives 400 VALIDATION_FAILED"
- `it.each` "C10 (A8): limit=%s gives 400" (3 linhas)
- "C10 (A8): limit 200 is accepted"
- "C12 (A8): an id that is not a uuid gives 400 VALIDATION_FAILED"
Manter: C8 (from>to na rota), C11 cursor adulterado, C12 conta inexistente → 404.
Cobertura: nada descoberto.

### apps/api/src/treasury/http/accounts.http.test.ts — TRIM — casos 5, remover 1
Motivo: lista de contas (ativas primeiro), seed idempotente da conta base, saldo = soma dos lançamentos = saldo final do extrato (A6): dinheiro.
Remover:
- "answers an empty list when there are no accounts" (trivial)
- (sugestão, dentro do C7) tirar a asserção `expect(BASE_ACCOUNT_NAME).toBe("Conta principal")` (testa constante)
Cobertura: nada descoberto.

### apps/api/src/treasury/http/ledger-from-events.http.test.ts — KEEP — casos 2, remover 0
Motivo: único fluxo ponta a ponta ativação → pagamento → outbox → ledger → saldo; e estorno devolve o saldo ao -principal. Dinheiro + outbox.

### apps/api/src/treasury/http/treasury-summary-accounts.http.test.ts — KEEP — casos 3, remover 0
Motivo: fix 98c5dab (totais do mês só de contas ativas) e origem do teto (conta base, não a primeira ativa; nulo sem conta base).

### apps/api/src/treasury/http/treasury-summary.http.test.ts — TRIM — casos 10, remover 2
Motivo: painel financeiro (caixa, emprestado, comprometido, juros/encargos, perdas, recuperação, previsão, desconto D-14, mês): dinheiro; C1–C7 ficam.
Remover:
- `it.each(["2027-13","2027-1","01/2027","1999-12"])` "C8 a C10 (A9): month %j answers 400" (regex de mês já testada em `treasury-summary.test.ts` do packages/schemas)
- "A11: reading the summary writes nothing" (invariante de leitura, baixa chance de regressão)
Cobertura: nada descoberto (`totalBalanceCents` e o resumo seguem cobertos por C1–C7).
Dúvida: A11 mantém garantia de GET sem efeito colateral; remoção é segura mas opcional.

### apps/api/src/treasury/infra/accounts.test.ts — TRIM — casos 5, remover 2
Motivo: constraints reais (default, `max_committed_bps` 0..10000) ficam.
Remover:
- "has exactly the columns of RFC-005 §6"
- "has the indexes of RFC-005 §6"
Cobertura: nenhuma (SQL).

### apps/api/src/treasury/infra/ledger-entries.test.ts — TRIM — casos 9, remover 2
Motivo: CHECKs de valor ≠ 0, tipo/componente/source_type, justificativa obrigatória no ADJUSTMENT, unicidade (source_event_id, component) — idempotência do consumidor — e FK da conta: integridade de dados, ficam.
Remover:
- "has exactly the columns of RFC-005 §6"
- "has the indexes of RFC-005 §6"
Cobertura: nenhuma (SQL).
Dúvida: o snapshot de índices é o único lugar que cita `ledger_entries_idempotency_key_key` (UNIQUE em `idempotency_key`); o comportamento é provado por create-account-entry-race e http de idempotência, então a remoção é aceitável.

### apps/api/src/treasury/infra/schema.test.ts — TRIM — casos 3, remover 2
Motivo: o teste "has every declared index in the migrated database…" é guarda real de deriva entre drizzle e migração (lê os índices declarados dinamicamente) e fica. "declares the expected indexes" é constante duplicada; o de FK testa o callback lazy do drizzle (biblioteca).
Remover:
- "declares the expected indexes of accounts and ledger_entries"
- "links ledger_entries.account_id to accounts.id (lazy foreign key of the drizzle schema)"
Cobertura: `infra/schema.ts` está excluído do limiar; nada perdido. A FK real continua provada por ledger-entries.test.ts ("refuses an account that does not exist").

### apps/api/src/treasury/public/account-balance.test.ts — REMOVE — casos 2, remover 2
Motivo: `accountBalanceCents` não tem nenhum chamador em produção (só o teste) — código morto; `totalBalanceCents` é usado por `treasury-summary.ts` e já coberto por treasury-summary.http (C1–C7) e treasury-summary-accounts (conta inativa).
Remover: arquivo inteiro.
Cobertura: `public/account-balance.ts` perde cobertura apenas em `accountBalanceCents` (morto → apagar a função junto) e `totalBalanceCents` segue coberto pelo http.
Dúvida: porta pública da ADR-0005; se o dono quiser manter a função como API de módulo, manter o teste dela.

### apps/api/src/treasury/public/account-lookup.test.ts — KEEP — casos 3, remover 0
Motivo: `isActiveAccount` é usado por payments (2 pontos) e lending (2 pontos); ativa/inativa/inexistente — validação de conta antes de mexer em dinheiro. Cobertura direta barata.

---------------------------------------------------------------------------
## Observações do lote

1. **Validação campo a campo repetida nos http**: addresses (~40 linhas), pix-keys (~20), people (~17), treasury (entries 6, statement 8, summary 4). Os schemas zod já têm testes próprios em `packages/schemas`. Basta 1–3 linhas por rota para provar o mapeamento 400/VALIDATION_FAILED. Também há `id` malformado/UUID v4 repetido 3 vezes por recurso (POST/PATCH/DELETE); deixar um.
2. **Família de ramos defensivos só para o 100%** (`people/infra/defensive-branches`, `people/application/update-race`, 1º teste de `treasury/application/ledger-repository`, guardas de `person-write-error`): removê-la derruba cobertura de: `address-repository.ts` e `pix-key-repository.ts` ("insert returned no row"), `address-service.ts`/`pix-key-service.ts` (`update === null`), `people.service.ts` (`get` null → NOT_FOUND, rethrow em `list`, passagem de `writeError`) e `ledger-repository.ts` (throw "insert returned no row"). Decisão do dono: (a) manter só update-race + defensive-branches como estão; (b) simplificar o código defensivo (trocar por asserção/`!`/ramo único) e então apagar os testes; ou (c) baixar o limiar nesses arquivos. Recomendo (b).
3. **Duplicatas de arquivo inteiro entre camadas**: `person-update.test.ts` (coberto por PATCH http), quase todo `person-repository.test.ts` e `person-list.test.ts` (cobertos por people.http GET), `ledger-repository.test.ts` caso 2 (coberto por race + http).
4. **Snapshots de colunas e índices** em 5 arquivos infra (people addresses/persons/pix-keys; treasury accounts/ledger-entries) + testes de FK/constantes em `treasury/infra/schema.test.ts`: frágeis, quebram a cada migração legítima; os testes de CHECK/UNIQUE/FK ao lado já provam o comportamento. Fora deste lote, conferir se `db/` tem teste de migração que já cobre colunas.
5. **Código morto detectado**: `accountBalanceCents` (treasury/public/account-balance.ts, sem chamador); parâmetro `active` de `listPersons` (serviço sempre passa `null`, só o C15 usa `false`/`true`).
6. **Testes frágeis/baseados em mock mantidos de propósito**: `account-statement-snapshot` (espiona `db.transaction`; guarda do fix e149bbf). Removidos: os 2 "no máximo 4 consultas" de person-sheet (espiam `client.query` por SQL).
7. **Pontos fortes (manter)**: ledger-consumer (dinheiro/outbox), account-entries (lançamento manual com auditoria e idempotência), idempotência (fix b7d9744), treasury-summary e seus fixes (98c5dab, 7887f9c), ledger-from-events (e2e), regressões DEF-005/017/018, d895dd5.
8. Contagens de "casos" seguem o `lote-7.txt` (it + it.each = 1 cada); linhas de tabela cortadas somam à parte (~85), por isso o percentual real de redução de execuções é maior que 27%.

---

# Lote 10 — packages/finance (motor financeiro)
Totais: arquivos 15 (KEEP 5 / TRIM 10 / REMOVE 0); casos 173 → remover 16 (9%)
(contagem por `it(...)`; cada `it.each` conta como 1, as linhas de tabela não foram tocadas)

Leitura: li os 15 arquivos inteiros e o código de produção de split, rounding, allocation, balance, partial-charges,
late-charges, discount, scheduled-prepayment e schedule. Todo o motor está em uso real (api e/ou web): nenhuma função
exportada é código morto, exceto o guard interno de `pairUp` (ver abaixo). Nada rodei; nada editei.

Critério aplicado: dinheiro manda. Só proponho remover (a) duplicata exata de valor/regra já provada em outro teste que
fica, (b) teste de constante/mensagem/getter/alias, (c) teste que só fecha ramo inalcançável. Nenhum teste de
regressão (E11-T13, DEF-015) nem exemplo de ouro (CA-xx, T-xx, OE-xx, D-xx) com valor próprio foi marcado.

## Arquivos

### packages/finance/src/allocation.test.ts — TRIM — casos 9, remover 1
Motivo: os 8 outros cobrem ordem encargos→juros→principal, mais antiga primeiro, saldo exato, excesso e pagamento inválido.
Remover:
- "AllocationError keeps the code and uses it as default message" (testa a classe de erro e o helper `errorCode` do próprio teste; `message ?? code` já tem os dois ramos cobertos por T-06 e "rejects zero or negative payments")
Cobertura: sem impacto (ambos os ramos de `message ?? code` continuam cobertos).
Dúvida: o mutante `??`→`&&` pode sobreviver no Stryker (mutação roda só local; ver Observações).

### packages/finance/src/balance.test.ts — TRIM — casos 10, remover 2
Motivo: `payoffAmount` é alias de `outstandingBalance` e `openAmount` é soma de dois campos; ambos são exercidos em dezenas de outros testes.
Remover:
- "RN-C08: early payoff has no discount (equals outstanding balance)" (mesmo ref 2027-02-16 e o mesmo 693000 já provado em "RN-E02: charges are computed at ref…"; `payoffAmount` segue coberto por discount.test e properties.test)
- "openAmount sums principal and interest" (getter trivial; 115000 é o mesmo exemplo CA-01 usado em todo lugar)
Cobertura: sem impacto.
Mantidos de propósito: CA-05, RN-E02, T-07 (carência = ainda CURRENT) e "paid installment does not make loan overdue" (fronteiras do `loanStanding`, que alimenta a carteira/inadimplência).

### packages/finance/src/date.test.ts — TRIM — casos 12, remover 1
Motivo: aritmética de calendário é base de todo vencimento e de toda mora; as tabelas (bissexto, fim de mês, 30 dias, âncoras de regex) são complementares e ficam.
Remover:
- "errors carry a stable code" (`new DateError("x").code` é constante; nenhum consumidor usa INVALID_DATE — grep em apps/ e packages/)
Cobertura: sem impacto.
Dúvida/sobreposição (não removi): "treats 1900 as non-leap and 2000 as leap" e "century rules: 2100/2400" provam a mesma regra gregoriana por dois caminhos (isoDate e addDays/daysBetween); "adding many months crosses years" repete o padrão das linhas de `addMonths`. Redundância pequena, custo de manter ~zero.

### packages/finance/src/discount.test.ts — TRIM — casos 13, remover 2
Motivo: D-01..D-06 e os casos de ordem/empate protegem a regra de desconto de quitação (dinheiro): ficam todos.
Remover:
- "DiscountError carries its code as message" (constante da classe; o `code` já é verificado por `codeOf` em D-05, D-06 e RN-D)
- "maxDiscount sums open interest and late charges, never principal" (os mesmos valores 22500 e 126666 já são asserção de `result.maxDiscount` em D-04 e D-02, e D-01 dá 50000; sobra só `maxDiscount([])=0`, que o `reduce` com valor inicial 0n garante)
Cobertura: sem impacto (`maxDiscount` é chamada por `allocatePayoffWithDiscount` e pelas propriedades).
Sobreposição (mantida): D-03 (no teto, só principal em dinheiro) e D-05 (no teto aceito) provam o teto por dois cenários; a propriedade D-15 quase nunca sorteia o teto exato (ver Observações), então os dois exemplos são necessários.

### packages/finance/src/due-dates.test.ts — KEEP — casos 5, remover 0
Motivo: T-08/T-09/T-10 (semanal, fim de mês 31→28→31, bimestral) e as recusas de entrada geram os vencimentos de todo contrato. "single installment" é variação simples mas barata e cobre `count=1`.
Cobertura: —

### packages/finance/src/interest.test.ts — TRIM — casos 6, remover 1
Motivo: a fórmula `P × taxa × períodos` já é provada por T-03 (6 meses, valor da CA-01), T-11 (fracionário 28/30), "rounds half up once" e pelo cronograma.
Remover:
- "T-04: interest-only period of 8.000,00 at 10% = 800,00" (mesmo caminho de `months(1n)` que "rounds half up once", e a CA-04 em schedule.test dá 5.000×10%=500; variação trivial de valor)
Cobertura: sem impacto.

### packages/finance/src/late-charges.test.ts — KEEP — casos 7, remover 0
Motivo: multa + mora pro rata + arredondamento + carência (<, =, +1 dia), multa com meio-para-cima, zero em aberto. É a fórmula de encargos, nada redundante de fato: RN-E01 (30 dias, mês cheio) e RN-E02 (14 dias, arredondamento 6.667→6.500) diferem no arredondamento.
Cobertura: —
Nota: T-07 "days < grace" (4 dias) e "days = grace" (5) são quase iguais; deixei porque formam a trinca de fronteira com "6 dias". Chamada interna de `lateChargesWithHistory` também depende deste arquivo.

### packages/finance/src/money.test.ts — TRIM — casos 9, remover 3
Motivo: `parseReais`/`formatReais` são o único ponto de entrada de valores digitados (DEF-015 incluso, linhas "1000", "1000.00", "1.000"): a tabela fica inteira.
Remover:
- "cents brands a bigint without changing it" (brand de tipo/identidade; `cents` é exercido em todo teste)
- "parse and format round-trip" (6.900,00 já tem o par parse/format coberto pelas tabelas; "1.150,00" e "1.234,56" idem)
- "errors carry a stable code and a useful message (mutation review)" (literal de mensagem e constante `INVALID_MONEY`; nenhum consumidor usa; `parseReais("abc")` e `bps(-1n)` seguem testados nas tabelas/ "bps brands…")
Cobertura: sem impacto.
Dúvida: o último existe para matar mutantes de string (commit d1034bc, "94% mutation score"); ver Observações. Também há redundância interna não removível por `it`: em "negative values keep the cents after the sign" a linha -123456→"-1.234,56" repete a forma de "-1.150,00" da tabela de formatReais (o -105→"-1,05" é a que importa).

### packages/finance/src/open-ended.test.ts — KEEP — casos 38, remover 0
Motivo: contrato aberto (RFC-006) é o fluxo mais recente e o mais cheio de regra de dinheiro (cronogramas A e B, reforço OE-27/28, alocação de pagamento regular/reforço, cotação, quitar em N parcelas). Cada `it` tem números próprios (OE-01..OE-28); nenhum é variação trivial.
Sobreposições sem remoção: `prepaymentQuote` OE-03/04 e OE-05 repetem (228500 / 500000) os totais de juros dos cronogramas A e B, mas por caminho diferente (cotação sobre estado com 2 parcelas geradas, datas diferentes); `firstPeriodInterest(t)=100000` repete o juros da OE-01, mas a 2ª asserção (633 bps → 6500) é nova.
Cobertura: —
Dúvida: arquivo grande (511 linhas) com 4 `it` de várias asserções ("facts", "dates and first period", "OE-18 and invalid amounts", "has no effective date…"); se quebrar fica mais difícil localizar, mas não há duplicata.

### packages/finance/src/partial-charges.test.ts — TRIM — casos 18, remover 2
Motivo: regressão de defeito real (E11-T13: multa só uma vez, mora desde o último pagamento, dado legado) — o arquivo todo é dinheiro e fica, menos duas duplicatas.
Remover:
- "CA-05 keeps its value with an empty history" (mesmas asserções exatas, 2500 e 102500, do teste CA-05 de balance.test; o caso `payments: []` já é coberto pelo seguinte, "an empty history gives the same charges as no history at all")
- "C3: the late interest grows with the days since the payment, not since the due date" (a premissa "mora conta desde o pagamento, não desde o vencimento" já é provada por C2 e por C6; este só repete com 20 dias em vez de 10)
Cobertura: sem impacto.
Dúvida: o C3 é a única asserção direta de 14000 para 20 dias via `lateChargesWithHistory`; se o dono quiser zero risco, mantenha.
Mantidos: "C5: paid and owed together equal what would be charged in one go" (invariante, não valor), as duas ordens do histórico, legado, "payment with charges paid before the fine is due", e a propriedade "paying the whole balance clears it" (única que exercita pagamentos parciais encadeados).

### packages/finance/src/properties.test.ts — KEEP — casos 4, remover 0
Motivo: 4 propriedades fast-check (splitEvenly, generateSchedule, allocatePayment, allocatePayoffWithDiscount) com semente fixa. Provam invariantes (soma fecha, nada negativo, caixa + desconto = total) em espaço grande que nenhum exemplo cobre.
Sobreposição com os exemplos de ouro: ver Observações (a propriedade não torna os exemplos redundantes).
Cobertura: —

### packages/finance/src/rounding.test.ts — TRIM — casos 6, remover 1
Motivo: `roundToStep` é o arredondamento comercial de todas as parcelas; a tabela T-13 + empate + outros passos + recusas basta.
Remover:
- "CA-01: interest 189.900 rounds to 190.000" (mais uma linha da mesma regra da tabela T-13; o fluxo CA-01 completo já é provado em schedule.test "CA-01" e "T-14")
Cobertura: sem impacto.
Sobreposição (mantida): em "tie rounds up" a linha 250/500 é um empate igual ao 9250→9500 da tabela; a de 50/100 é o outro passo.

### packages/finance/src/schedule.test.ts — TRIM — casos 23, remover 2
Motivo: gerador de cronograma (Price/juros simples + passo + resto na última parcela + parcela fixa + taxa implícita). CA-01..CA-04, T-11/T-12/T-14 são golden cases do PRD e ficam.
Remover:
- "pairUp" → o `it` "pairs lists of the same length and rejects different lengths" (helper interno, só usado em `generateSchedule`, sempre com listas de mesmo tamanho: `generateDueDates` e `splitEvenly` devolvem `count` itens; o ramo `throw` é inalcançável e o teste existe só para fechar cobertura)
- "ScheduleError carries its code" (constante `INVALID_SCHEDULE`; nenhum consumidor usa)
Cobertura: **atenção** — remover o teste do `pairUp` deixa descoberta a linha/ramo `throw new ScheduleError("lists differ in length")` e a condição `right[index] === undefined || length !== length` em `packages/finance/src/schedule.ts` (limite 100%). Solução para o dono decidir: simplificar `pairUp` (ou trocar por `dueDates.map((d, i) => [d, principals[i]])`) apagando o guard morto, em vez de manter teste só para cobri-lo.
Sobreposição (mantida): CA-01 e T-14 e T-12 geram o mesmo cronograma (6×1.150,00) por três ângulos (totais+datas / principal+juros / DAY 30); poderiam ser um teste só, mas cada um tem asserção própria.

### packages/finance/src/scheduled-prepayment.test.ts — KEEP — casos 9, remover 0
Motivo: reforço programado (RFC-009, PRD-005), feature viva (api e web usam). Caso do Joel com valores fechados, resto na última parcela, taxa equivalente, validações (parcela que não cobre o principal, posição fora do intervalo) e `normalizePrepaymentPositions`.
Sobreposição: "principal não divisível por n" reprova a mesma regra de `splitEvenly`, mas verifica também juros totais; fica.
Dúvida: as 3 validações podem estar duplicadas em zod (packages/schemas) — não é duplicata *dentro* do lote e o motor tem limite 100% de ramos, então mantive.

### packages/finance/src/split.test.ts — TRIM — casos 4, remover 1
Motivo: divisão em centavos com resto na última parcela (RFC-002 §3.2), usada por schedule e scheduled-prepayment.
Remover:
- "T-02: should split 500000 into [83333 x5, 83335]" (mesmo caso do T-01 — 6 partes, resto 2; e o `83333×5 + 83335` já é asserção explícita de "T-14" em schedule.test)
Cobertura: sem impacto.
Sobreposição (mantida): em "exact division, single part and sum always closes" a asserção `soma de 100001/7` é subsumida pela propriedade "splitEvenly: parts sum to total", mas as demais (divisão exata, 1 parte, 0) não.

## Observações do lote

1. **Exemplos de ouro × propriedades**: as propriedades não substituem os exemplos. Em `allocatePayment` o ramo `amount === balance` (todas PAID) praticamente nunca é sorteado (`((raw-1) % balance)+1` só chega a `balance` com probabilidade ~1/balance); o mesmo vale para o teto exato do desconto (`limit`) na propriedade D-15. Por isso RN-C08, T-06, D-03 e D-05 precisam ficar. Além disso `seed` fixa em tudo (20261114/20261121, 300 runs): as propriedades são, na prática, um conjunto determinístico de 300 casos, não exploração contínua; isso é aceitável, só não conte como "fuzz".
2. **Sobreposição real entre exemplos, não removida por prudência**: CA-05 aparece em balance (1.025,00), allocation (CA-06 paga 1.025,00), discount (D-04, teto 22.500) e partial-charges (história vazia); T-07 (carência) em late-charges e balance; T-11 em interest e schedule; CA-01 em schedule (3 testes), split (T-01/T-02), balance (ca01) e allocation (T-05). Cada um valida uma camada diferente (fórmula, cronograma, saldo, alocação), então é "defesa em camadas" e não andaime. Só removi onde o **valor e a camada** eram idênticos (balance CA-05 × partial-charges, split T-01 × T-02, rounding CA-01 × T-13).
3. **Testes escritos para matar mutante** ("mutation review", "added in Claude review"): `date` (7 rejeições + 4 aceites + séculos), `money` (grandes valores, negativo, mensagens), `schedule` ("odd step rounds the exact quotient"). A maioria prova regra real (regex ancorada, 30 dias, passo ímpar) e fica. As exceções são os 5 testes de **mensagem/constante de erro** (AllocationError, DiscountError, DateError, ScheduleError, MoneyError): só matam mutantes de string. O Stryker (`mutation`, limiar `break: 90`) roda local, fora do CI (docs/travas.md §Teste de mutação) e o harness está suspenso, então nada quebra automaticamente; se o dono quiser manter o score sem esses testes, basta `mutator.excludedMutations: ["StringLiteral"]` no `stryker.config.json`. Não rodei o Stryker; o impacto no score é estimativa.
4. **Código morto**: só o guard de `pairUp` (inalcançável). Todo o resto de `packages/finance/src` é consumido por apps/api ou apps/web (grep em cada função exportada).
5. **Risco de cobertura 100%**: as 16 remoções só afetam cobertura em um ponto — o `throw` de `pairUp` em schedule.ts (ver acima). Os demais construtores de erro seguem cobertos pelos `throw` dos testes de recusa.
6. **Resultado**: o pacote é o que mais se justifica no projeto (dinheiro, bigint, regressões reais). Ganho de limpar é pequeno (9%); o valor está em não tocar nos outros 91%.

---

# Lote 11 — packages/schemas (contratos zod)
Totais: arquivos 38 (KEEP 3 / TRIM 13 / REMOVE 22); casos 338 → remover 249 (74%)
(Contagem em blocos `it`/`it.each` da listagem do lote. Em execução o `api.test.ts` expande ~400 testes e o `events.test.ts` ~72 pela matriz `describe.each`; a suíte do pacote roda 1126 testes, então em testes reais a fatia removida passa de 40%.)

Método: li os 38 arquivos; conferi usos no `apps/api` e `apps/web`; rodei só a suíte do pacote com cobertura (38 arq / 1126 testes, 100% das 4 métricas, 13 s) e uma cobertura por arquivo para medir "o que só este teste cobre". Relatórios foram para /tmp, nada no projeto.

Duplicidade confirmada: (a) `ZodValidationPipe` roda `safeParse` em todo corpo/query, então todo request schema já é exercitado pelos http tests; (b) os serviços da API fazem `Response.parse(...)` em runtime (portal-loans, allocation-preview, dashboard*, pix-charge, account-statement etc.), então um shape de resposta errado quebra o http test; (c) vários http tests ainda fazem `safeParse` do contrato (person*, payment*, account*, adminMe, portalAccess, adminUser*, payoffQuote, dashboard*, portalLoan*, defaultTerms, loanCancellation, loanDetail/List); (d) as regras cruzadas de empréstimo (taxa XOR parcela, INTEREST_ONLY, reforço programado) têm 400 nos http tests `loans-installment-amount`, `loans-open-ended`, `loans-scheduled-prepayment`; (e) os eventos são `.parse`d no código de produção (payments, loans, mark-paid-off, reopen, cancel) e `safeParse`d nos http tests de confirm/reverse/discount/activate/write-off.

## Arquivos

### packages/schemas/src/input-rules.test.ts — KEEP — casos 8, remover 0
Motivo: parse/validação de texto de dinheiro, taxa e inteiro dos formulários web (DEF-021); lógica pura, dinheiro.
Cobertura: único teste do arquivo (75 itens exclusivos); o `input-rules.ts` inteiro cai sem ele.

### packages/schemas/src/pix-key-value.test.ts — KEEP — casos 7, remover 0
Motivo: dígitos de CPF/CNPJ, telefone e forma canônica da chave Pix; lógica de verdade, base do cadastro de chave Pix.
Cobertura: 6 itens exclusivos.

### packages/schemas/src/api/people/pix-key.test.ts — KEEP — casos 4, remover 0
Motivo: o schema devolve a chave na forma canônica e recusa valor incoerente com o tipo (integridade do dado que vira cobrança Pix).
Cobertura: 5 itens exclusivos em pix-key.ts.

### packages/schemas/src/api/lending/scheduled-prepayment.test.ts — TRIM — casos 10, remover 2
Motivo: `scheduledPrepaymentIssues` é regra de dinheiro (total do contrato > principal, XOR periodicidade/posições, posições únicas e no intervalo). Fica.
Remover:
- "accepts a line whose total is the fixed installment plus the prepayment" (só o caso feliz; a recusa fica)
- "keeps the old types accepted and refuses scheduled fields on them" (repetido por `loans-scheduled-prepayment.http` "campos de reforço em outros tipos" e por `loans-draft`)
Cobertura: 40 itens exclusivos (scheduled-prepayment.ts 30, simulate-loan.ts 10), mantidos pelos casos que ficam.

### packages/schemas/src/api/payments/pix-receiver.test.ts — TRIM — casos 9, remover 3
Motivo: limites do BR Code (e-mail 77, nome 25, cidade 15, exige letra/dígito sem acento) e canonização da chave: regra real, vem da integração Pix.
Remover:
- "rejects an unknown field"
- "rejects a negative version"
- "accepts no receiver at version 0 and a stored receiver" (resposta, já `safeParse`d em `pix-receiver.http`)
Cobertura: 7 itens exclusivos, mantidos pelos casos de regra.

### packages/schemas/src/api/payments/allocation-preview.test.ts — TRIM — casos 9, remover 5
Motivo: as refinações de soma (totais = amountCents, alocações = totais, desconto = discountAllocations) são invariantes de dinheiro; ficam. O resto é zod. O serviço dá `allocationPreviewResponse.parse` em runtime e `allocation-preview.http` valida a resposta.
Remover:
- "C17 (A14): accepts the allocations, the totals and the balances, all integers"
- "C17 (A12): accepts a deferred preview with empty allocations and null balances"
- "C17 (A13): accepts a recovery preview on a written-off loan"
- "C18 (A14): rejects a fractional, negative or text amount in any money field"
- "C18: rejects an unknown installment status, a missing field and an unknown key"
O describe "allocationPreviewRequest: discount" fica (desconto é dinheiro; dúvida: `payments-discount.http` já recusa).
Cobertura: 8 itens exclusivos (ramos das refinações), mantidos pelos casos que ficam. Dúvida: os "accepts" fazem o papel de controle positivo das refinações; se o dono quiser, manter um.

### packages/schemas/src/api/treasury/treasury-summary.test.ts — TRIM — casos 11, remover 6
Motivo: a regra útil é a soma dos pares bps (committed + available = 10000, par nulo junto, limites 0/10000); resto é zod. `treasury-summary.http` faz parse da resposta.
Remover:
- "accepts a complete summary"
- "accepts a negative cashCents"
- "accepts a null maxCommittedBps"
- `refuses month %j` (it.each)
- "refuses an unknown key"
- "refuses a missing forecastCents"
Cobertura: 1 item exclusivo (refinação da soma), mantido.

### packages/schemas/src/api/lending/loan-views.test.ts — TRIM — casos 5, remover 3
Motivo: "DEF-011" é regressão de defeito real (originLoanId obrigatório, null ou id) e o caso C1 protege `version` do lock otimista. O resto é zod, e `loans-list`/`loans-detail` http fazem parse.
Remover:
- "accepts a fixed installment amount, in cents"
- "C17 (A10): accepts a list page and a detail made of integers, with null outside ACTIVE"
- "C18 (A10): rejects fractional money, an unknown status and an unknown key"
Cobertura: 0 exclusivos.

### packages/schemas/src/api/access/portal-loans.test.ts — TRIM — casos 10, remover 8
Motivo: o portal é fronteira de segurança (RF-63): o guard "rejeita a chave extra em todos os níveis" (personId, cpf, internalNotes, taxas, accountId, paymentId, pixEndToEndId etc.) é o que impede vazar dado interno. Fica. O restante é aceite/recusa de enum e inteiro.
Remover:
- "A2: accepts the RFC-004 example completed"
- "A2: accepts nextInstallment null"
- os 'rejects' sem nome de bloco do detalhe (decimal, negativo, situação, método e status de parcela desconhecidos)
- `A4: accepts situation %s`
- `A4: accepts method %s`
- "A2: accepts an empty items array"
- "A1: accepts an item with and without nextDueDate"
- "A4: rejects an unknown situation"
Manter: `A3: rejects the extra key %s at every level` e `A3: rejects the extra key %s in the item and at the top`.
Cobertura: 0 exclusivos. Dúvida: `portal-loans.http` (C12 chaves = chaves do schema, C13 sem vazamento) e o `.parse` strict do serviço já cobrem; mantive porque é segurança.

### packages/schemas/src/events/events.test.ts — TRIM — casos 12, remover 6
Motivo: a matriz `describe.each` (12 eventos × 6 casos, ~72 testes) é comportamento do zod (obrigatório/enum/strict/versão). Os eventos são `.parse`d na produção e `safeParse`d em `payments-confirm/reverse/discount`, `loans-activate`, `loans-write-off`. As somas de alocação e desconto (RN-T03, RFC-007 §3.7) são dinheiro e ficam.
Remover:
- "<type>: accepts a valid event (RFC-004 §7)"
- "<type>: accepts the optional fields"
- "<type>: rejects a missing required field"
- "<type>: rejects invalid values"
- "<type>: rejects unknown payload fields (no personal data in events)" (dúvida leve: "sem dado pessoal em evento" é privacidade, mas é `strictObject` do zod e a produção dá `.parse`)
- "<type>: rejects a wrong type, version or envelope field"
Manter: describe "discount (RFC-007 §3.7)" (4) e "allocations" (2).
Cobertura: 27 itens exclusivos são statements de módulo dos 12 arquivos de evento. Sem a matriz, só payment-confirmed/payment-reversed ficam importados pelos casos mantidos; os outros (installment-paid, loan-*) perdem cobertura de linhas só por não serem importados nos testes do pacote (código vivo, usado pela API).

### packages/schemas/src/api/api.test.ts — TRIM — casos 33, remover 14
Motivo: arquivo de 1203 linhas; ~400 testes da matriz `describe.each(cases)` de 80 schemas (5 casos cada: valido/opcionais/falta campo/valor inválido/campo desconhecido) são puro zod; os request schemas já passam pelo `ZodValidationPipe` em cada http test e as respostas por `.parse` nos serviços. Ficam as regras com lógica (RF-30 lançamentos, CPF, telefone, normalização de máscara, taxa XOR parcela).
Remover:
- "<name>: accepts a valid body (RFC-004)"
- "<name>: accepts the optional fields"
- "<name>: rejects a missing required field"
- "<name>: rejects invalid values"
- "<name>: rejects unknown fields (calculated fields never come in, ADR-0005)"
- "a schedule line total is principal + interest (RFC-005 installments)" (refinação da resposta, já `.parse`d em runtime no simulate; dúvida leve, é dinheiro)
- "carries field errors and the successor loan (RFC-004 §6)" (problemSchema, zod)
- `accepts` do describe "attachment types (iPhone photos included)" (it.each de MIME)
- "maps to 409 and only to 409" (DUPLICATE_CPF, constante)
- "maps to 500" (INTERNAL_ERROR, constante)
- "SINGLE_PAYMENT has exactly one installment" do describe "createLoanRequest rules (RF-11)" (idêntico ao do simulate e coberto por `loans-draft.http`)
- "defaults the limit to 20" (personListQuery; repetido em `people.test` C7 e no http de pessoas)
- `rejects limit %j` (personListQuery; idem)
- "the installment amount must be a positive integer" (zod)
Manter: "SINGLE_PAYMENT has exactly one installment" (simulate), accountEntryRequest (3), cpfSchema (2), phoneSchema/loanNumberSchema (2), personListQuery search (2), máscara CPF/telefone (5), taxa OU parcela (2 restantes).
Cobertura: 32 itens exclusivos, quase todos statements de módulo dos arquivos de schema que só esta matriz importa (simulate-loan 3, create-person 2, address 4, search 4, admin-login 1, dashboard-portfolio 5, admin-users 7, attachment-upload-url 3, amend-loan, person-detail, activate-loan). Código vivo, usado pela API/web. A trava de 100% do pacote vai cair, ver Observações.
Dúvida: taxa OU parcela (2 casos) repete `loans-installment-amount.http`, mas é regra de dinheiro; mantido.

### packages/schemas/src/api/lending/open-ended.test.ts — TRIM — casos 17, remover 14
Motivo: as regras de INTEREST_ONLY (base, parcela fixa, sem nº de parcelas, renegociação herda taxa, modo "valor da parcela" recusado) têm 400 em `loans-open-ended.http` e `loans-scheduled-prepayment.http`. Ficam só as somas de evento com prepayment (dinheiro) e o caso do portal.
Remover:
- "needs the fixed installment, no installment count and no base"
- "needs the rate and refuses the installment-amount mode"
- "refuses installment fields on the other types and requires the count"
- "needs fixed installment and base, and no installment count (RN-C21)"
- "refuses the base on an installment contract"
- "accepts INTEREST_ONLY with fixed installment and base"
- "inherits the rate of the origin contract on INTEREST_ONLY"
- "refuses interest fields without INTEREST_ONLY"
- "parses the query amount from text and accepts an optional date"
- "accepts the quote with shortcuts and refuses fractional money"
- "accepts A and B side by side"
- "PaymentReversed mirrors the field"
- "exposes the prepayment range or null"
- "refuse the installment-amount mode together with INTEREST_ONLY"
Manter: "accepts an all-prepayment payment with an empty allocation list", "accepts allocations plus prepayment and refuses sums that do not match or an empty payment", "OE-26: PREPAYMENT carries amountCents and the others do not".
Cobertura: 22 exclusivos (simulate-loan 15, renegotiate-loan 4, payment-confirmed 1, amend-loan 1, update-loan 1), sobretudo statements; os do simulate-loan seguem cobertos por scheduled-prepayment.test.

### packages/schemas/src/api/payments/create-payment.test.ts — TRIM — casos 11, remover 8
Motivo: o desconto (RF-24/RN-D06) é dinheiro e fica; o resto é zod, e `payments-create.http` exercita o request.
Remover:
- "C28 (A20): accepts exactly loanId, accountId, paidAt, amountCents and method"
- `C28 (A20): accepts the method %s with no receipt` (it.each)
- os 4 casos sem nome de bloco de faltantes/valores inválidos/chave estrita (linhas 20–50)
- "accepts a reason of exactly 200 characters"
- "C31 (A20): has the same five fields as the request, with accountId instead of destinationKey" (paymentFieldsSchema, ligação com o form web)
Cobertura: 0 exclusivos.

### packages/schemas/src/api/people/people.test.ts — TRIM — casos 13, remover 9
Motivo: o `loadPersonResponse` com import dinâmico é andaime ("nasce no E9-T06", o arquivo já existe). Ficam as regras de domínio: CPF nulo em ficha importada, null limpa campos, `referredById`/`cpf null`/`active` recusados no update (indicação fixa), CPF opcional no create.
Remover:
- "C1 (A1): aceita a resposta básica exata, com e sem opcionais"
- "C8 (A8): é estrito e não aceita campos agregados da ficha"
- "C9 (A9): exige version e não aceita null nos opcionais"
- "C5 (A5): lista vazia, propriedade extra e CPF ausente"
- "C9/C10 (A9, A10): version é obrigatória, inteira e não negativa, com null aceito nos opcionais"
- "C9 (A9): campos ausentes continuam ausentes e os informados são validados e aparados"
- "C3/C11 (A3, A11): DUPLICATE_CPF e VERSION_CONFLICT são 409, o problem valida e PATCH aceita birthDate null" (constantes)
- "C2 (A2): create normaliza máscara, recusa nulo em opcional; update aceita o mesmo CPF mascarado" (repetido em api.test "masked CPF…")
- "C7 (A7): query usa limit 20 por padrão, aceita 1 a 100 e recusa o resto; cursor aceita null" (repetido em api.test)
Cobertura: 0 exclusivos.

### packages/schemas/src/api/treasury/account-statement.test.ts — TRIM — casos 20, remover 16
Motivo: resposta é zod puro (parse em `account-statement.ts` e `accounts.http`); da query ficam só os limites de paginação e `from <= to`.
Remover:
- "accepts a statement with items"
- "accepts null from, to and nextCursor, and an empty period"
- "accepts a cursor string"
- "accepts negative signed balances and amounts"
- `refuses a float %s` (openingBalanceCents/closingBalanceCents)
- `refuses a missing %s`
- "refuses a float amountCents in an item"
- "refuses a float balanceAfterCents in an item"
- "refuses an item without balanceAfterCents"
- "refuses an unknown key in the statement"
- "refuses an unknown key in an item"
- "A8: accepts the period, a text limit converted to number and a cursor"
- "A8: accepts from equal to to, and only one of them"
- "A8: refuses invalid dates"
- "A8: refuses an empty or oversized cursor"
- "A8: refuses an unknown key"
Manter: "A8: applies the default limit of 50…", "A8: refuses from after to, pointing at the from field", "A8: accepts the limit borders 1 and 200", "A8: refuses limits outside 1..200 and non numeric text".
Cobertura: 0 exclusivos.

### packages/schemas/src/fake-cpf.test.ts — TRIM — casos 7, remover 3
Motivo: `fakeCpf` gera CPF de fixture, usado nos testes web e no código da API; mantenho determinismo, dígitos verificadores válidos e RangeError. `fake-cpf.ts` está fora da cobertura.
Remover:
- "seeds diferentes geram CPFs diferentes"
- "os 9 primeiros dígitos são o seed com zeros à esquerda"
- "produz CPF válido para uma varredura de seeds" (2000 seeds, o caso dos dígitos já prova a regra)
Cobertura: 0 (arquivo excluído da cobertura).

### packages/schemas/src/api/access/admin-me.test.ts — REMOVE — casos 7, remover 7
Motivo: zod puro (uuid, tamanho de string, role enum, chave extra). `auth.http` já faz `adminMeResponse.safeParse`.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/access/portal-access.test.ts — REMOVE — casos 5, remover 5
Motivo: booleano e instante em zod; `portalAccessResponse` está nos http de acesso ao portal. O alias `portalAccessRequest` é mantido só por importadores antigos.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/access/portal-session.test.ts — REMOVE — casos 3, remover 3
Motivo: valida o CPF com `cpfSchema` (testado em api.test, que fica) e chave extra; os http de `portal-session` cobrem login e recusa.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/core/health.test.ts — REMOVE — casos 2, remover 2
Motivo: schema de `/health` em zod; o teste do health na API já usa `healthResponseSchema`.
Remover: arquivo inteiro.
Cobertura: `health.ts` já está excluído da cobertura.

### packages/schemas/src/api/imports/import-report.test.ts — REMOVE — casos 16, remover 16
Motivo: 16 casos de zod puro (negativos, float, enum de motivo, ids, chaves extras) com import dinâmico (`loadSchema`, andaime do TDD). Relatório de importação é uma tela de leitura.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/lending/amend-loan.test.ts — REMOVE — casos 4, remover 4
Motivo: campos de rascunho em zod + a refinação allowed/blocked da resposta; `loans-amend.http` cobre o fluxo.
Remover: arquivo inteiro.
Cobertura: 2 itens exclusivos em amend-loan.ts (ramos da refinação). Dúvida baixa.

### packages/schemas/src/api/lending/cancel-loan.test.ts — REMOVE — casos 5, remover 5
Motivo: trim de motivo e chaves; `reasonSchema` é o mesmo de write-off/reject/reverse; `loans-cancel.http` faz parse de `loanCancellationResponse`.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/lending/dashboard-forecast.test.ts — REMOVE — casos 3, remover 3
Motivo: dias 7/14/31 e resposta com centavos inteiros em zod; `dashboard-forecast.http` faz parse da resposta.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/lending/dashboard-today.test.ts — REMOVE — casos 12, remover 12
Motivo: formato dos blocos do painel (C17–C26: faltantes, negativos, daysOverdue ≥ 1, strict); `dashboard-today.http` e `dashboard-pending.http` fazem parse, e o serviço dá `.parse`.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/lending/payoff-quote.test.ts — REMOVE — casos 4, remover 4
Motivo: resposta com inteiros/zero/negativo em zod; `payoff-quote.http` faz parse (os valores são checados lá, contra o cálculo).
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/lending/renegotiate-loan.test.ts — REMOVE — casos 7, remover 7
Motivo: cópia quase literal de renew-loan.test (mesmos ajustes); `loans-renegotiate.http` e `loans-open-ended.http` cobrem as recusas.
Remover: arquivo inteiro.
Cobertura: 4 itens exclusivos em renegotiate-loan.ts (statements do módulo).

### packages/schemas/src/api/lending/renew-loan.test.ts — REMOVE — casos 4, remover 4
Motivo: zod (firstDueDate obrigatório, ajustes, chave fora); `loans-renew.http` cobre.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/lending/update-default-terms.test.ts — REMOVE — casos 7, remover 7
Motivo: intervalos numéricos (bps ≤ 10000, carência ≤ 365, passo 1..100000), negativos, string, faltantes, strict: puro zod. `default-terms-update.http` cobre o endpoint. Dúvida baixa: são limites de juros/multa, mas o valor mora no schema e o http confere.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/lending/update-loan.test.ts — REMOVE — casos 5, remover 5
Motivo: parcial/completo/chaves/valores inválidos de zod; `loans-draft.http` (PATCH) cobre.
Remover: arquivo inteiro.
Cobertura: 2 itens exclusivos em update-loan.ts (statements).

### packages/schemas/src/api/lending/write-off-loan.test.ts — REMOVE — casos 2, remover 2
Motivo: trim e chave extra do `reasonSchema`; `loans-write-off.http` cobre.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/payments/payment-views.test.ts — REMOVE — casos 21, remover 21
Motivo: status, versão, item de lista, resposta, query e lista: zod puro; `payments-list/create/confirm/reverse/reject.http` fazem parse de `paymentResponse` e `paymentListResponse` e o serviço dá `.parse`.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/payments/pending-payments.test.ts — REMOVE — casos 10, remover 10
Motivo: oito campos e chave estrita (sem nome/número de contrato) em zod; `pending-payments.test` na API usa o schema de resumo.
Remover: arquivo inteiro.
Cobertura: 2 itens exclusivos em pending-payments.ts (statements).

### packages/schemas/src/api/payments/portal-pix.test.ts — REMOVE — casos 10, remover 10
Motivo: opções/pedido/resposta de cobrança Pix e aviso PENDING_REVIEW em zod; os http de `portal-pix` fazem o fluxo e `pixChargeResponse` é `.parse`d no serviço.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/payments/reject-payment.test.ts — REMOVE — casos 5, remover 5
Motivo: `reasonSchema` de novo (trim, vazio, 500 caracteres, strict) e `paymentStatusSchema` com REJECTED (já em payment-views); `payments-reject.http` cobre.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/payments/reverse-payment.test.ts — REMOVE — casos 3, remover 3
Motivo: mesma forma do reject-payment, mesmo `reasonSchema`; `payments-reverse.http` cobre o estorno.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/treasury/account-entry.test.ts — REMOVE — casos 9, remover 9
Motivo: enums de tipo/componente/origem e valor negativo em zod, com import dinâmico (andaime); `account-entries.http` faz `accountEntryResponse.parse` e as regras RF-30 do pedido ficam em api.test.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

### packages/schemas/src/api/treasury/account-summary.test.ts — REMOVE — casos 8, remover 8
Motivo: `accountSummarySchema`/`accountListResponse` em zod; `accounts.http` já faz `.parse` do `accountListResponse`.
Remover: arquivo inteiro.
Cobertura: 0 exclusivos.

## Observações do lote
- Cobertura ao remover os 22 arquivos inteiros (medido por cobertura por arquivo): ficam sem cobertura 10 de 820 itens (renegotiate-loan 4, amend-loan 2, update-loan 2, pending-payments 2), só statements de módulo. Com o corte também das matrizes de `api.test.ts` e `events.test.ts` (~470 testes que só importam schemas), mais ~40 itens de módulo perdem cobertura. Nada disso é código morto: todos os schemas são usados em runtime pela API (pipe/`.parse`) ou pelo web. O limiar de 100% do `packages/schemas/vitest.config.ts` não se sustenta sem esses testes. Opções: baixar o limiar do pacote, tirar `packages/schemas` do limiar (a cobertura real vem dos http tests da API), ou manter um teste de fumaça que importa o barrel `src/index.ts`. Cabe ao dono decidir; recomendo a segunda ou a terceira.
- Exclusões obsoletas no `vitest.config.ts`: `fake-cpf.ts` ("stub E4-T02") e `health.ts` ("stub E9-F02") estão fora da cobertura com comentário de stub, mas são código em uso.
- Andaimes de TDD ainda presentes: `loadSchema`/`loadPersonResponse` com import dinâmico (account-entry, account-statement, import-report, people) e comentário "nasce no E9-T06". Os arquivos já existem.
- Cópias entre arquivos: `reasonSchema` testado 4 vezes (cancel, write-off, reject, reverse); renew ≈ renegotiate; `paymentStatusSchema` em reject e payment-views; limit de `personListQuery` em api.test e people.test; `cpfSchema` em api.test, portal-session e fake-cpf.
- Constantes testadas: `errorStatus.DUPLICATE_CPF`/`VERSION_CONFLICT` = 409 (people.test) e DUPLICATE_CPF/INTERNAL_ERROR (api.test).
- O que justifica manter: `input-rules`, `pix-key-value`, `pix-key`, `scheduled-prepayment`, `pix-receiver`, somas de alocação/desconto/bps/prepayment, DEF-011, e a trava de chaves extras do portal. Isso são ~65 casos, e as regras de dinheiro e de vazamento que importam ficam todas.
- Nem todas as "dúvidas" acima são de risco: o corte de zod em `update-default-terms` (limites de juros/multa) e a matriz de eventos (privacidade) valem uma conferência do dono, já que os http tests só validam o formato que já conhecem.
- Não verifiquei `git log` por commits `fix:` além do DEF-011 e DEF-021 citados nos próprios testes.

---

# Lote 8 — apps/web/lib (clientes de API, helpers, simulação)
Totais: arquivos 45 (KEEP 15 / TRIM 22 / REMOVE 8); casos 298 → remover 102 (34%)
(Contagem de casos = a de lote-8.txt, aproximada: `it.each`/laços contam como 1.)

Contexto: ADR-0017, emenda de 19/11 — front sem teste; só lógica. A "Situação 12/12" diz que a emenda não obriga apagar a suíte web existente. Aqui julguei por valor: lógica de dinheiro/segurança fica; wrapper de fetch, texto de UI e constante saem. O `vitest.config.ts` do web tem limite de 85% em `lib/**` (só `lib/utils.ts`, `app/**` e `components/**` ficam de fora). Remover os wrappers de `lib/api` derruba essa cobertura (ver Observações).

## Arquivos — apps/web/lib/api

### api/auth.test.ts — KEEP — casos 10, remover 0
Motivo: cookie de sessão repassado à API, 401 → redirect ao login, `x-forwarded-for`/`cf-connecting-ip` repassados para auditoria e rate limit. É segurança/acesso.
Cobertura: protege `auth.ts`.

### api/client.browser.test.ts — REMOVE — casos 1, remover 1
Motivo: só prova que o guard `typeof window !== "undefined"` lança erro (ADR-0013, módulo server-only). Ramo defensivo trivial.
Remover: arquivo inteiro.
Cobertura: o guard em `client.ts` pode perder um ramo (a cobertura web é 85%, não 100%).
Dúvida: baixa confiança. Se o dono quiser manter o guard testado, manter. Não envolve dinheiro.

### api/client.test.ts — TRIM — casos 9, remover 1
Motivo: é o núcleo do `apiFetch` (URL, headers, problem+json, falha de schema, 401 com `PILLA_AUTH_ENFORCED`). Os outros wrappers contam com ele. Fica quase tudo.
Remover:
- "sem PILLA_API_URL lança erro e não chama fetch" (configuração defensiva)
Cobertura: ramo de config em `client.ts`.

### api/cookie-secure.test.ts — KEEP — casos 3, remover 0
Motivo: o flag `Secure` não pode ser desligado em produção. Segurança.

### api/dashboard.test.ts — REMOVE — casos 6, remover 6
Motivo: wrappers finos com `fetch` mockado. Cada caso confere string de URL e `parse` do zod. O `apiFetch` é provado em `client.test.ts` e os schemas em `packages/schemas`. O "dashboard client" de `payments.test.ts` repete um deles.
Remover: arquivo inteiro.
Cobertura: `lib/api/dashboard.ts` fica descoberto (só impacta o limite web de 85%).

### api/end-session.test.ts — KEEP — casos 2, remover 0
Motivo: regressão do DEF-009. O cookie é apagado mesmo com a API fora do ar.

### api/forwarded-for.test.ts — KEEP — casos 9, remover 0
Motivo: anti-spoofing do IP do cliente usado no rate limit. Cloudflare só vale com opt-in e com validação via `isIP`. Segurança.

### api/loans.test.ts — TRIM — casos 11, remover 8
Motivo: é cliente de API com `apiFetch` mockado. O que tem valor é o `If-Match` com a versão (concorrência otimista em operações que mexem em dinheiro). O resto é URL/método/zod, já cobertos por `client.test.ts` e pelos schemas. O caso "nenhum ponto de envio no web usa versão literal" faz regex no fonte de 7 arquivos TSX/ts (`emprestimos/[id]/page.tsx`, `baixa/page.tsx`, `editar/page.tsx`, `loan-draft-actions.tsx`, `write-off-form.tsx`, `edit-loan-form.tsx`, `emprestimos/actions.ts`). Hoje passa, mas quebra com qualquer renomeação.
Remover:
- "listLoans manda filtros na query"
- "getLoan propaga 404 como ApiProblem" (duplica `client.test.ts`)
- "createLoanDraft valida o aviso RN-C11"
- "renewLoan, renegotiateLoan e writeOffLoan chamam as rotas de transição"
- "resposta fora do schema vira ApiProblem" (duplica `client.test.ts`)
- "C5 (A5, E10-F09): getPayoffQuote e listAccounts"
- "C4 (A4, A5, E10-F11): ativar, cancelar, baixar e editar mandam exatamente a versão recebida, sem valor fixo" (redundante com C3)
- "C4 (A5, E10-F11): nenhum ponto de envio no web usa versão literal; todos leem loan.version" (teste de código-fonte frágil)
Ficam: "C3 (A2, E10-F12): updateLoan, cancelLoan e activateLoan mandam If-Match com a versão", "getLoanAmendment … amendLoan manda POST /amend com If-Match" e "getLoanCancellation … cancelLoanContract manda POST /cancellation com If-Match".
Cobertura: `loans.ts` perde cobertura de funções só repassadas (web 85%).
Dúvida: os dois casos amend/cancellation mantidos protegem `If-Match` em operações que revertem dinheiro. Mantive por conservadorismo. Dá para podá-los se o dono achar que o C3 basta.

### api/payments.test.ts — TRIM — casos 5, remover 3
Motivo: ficam os dois que protegem cabeçalho de integridade do pagamento: Idempotency-Key e If-Match. O resto é URL/query.
Remover:
- "previewAllocation faz POST na prévia com o corpo"
- "listPayments repassa os filtros na query e aceita chamada sem parâmetros"
- caso "dashboard client / getDashboardToday chama GET /dashboard/today" (duplicado de `dashboard.test.ts`)
Ficam: "createPayment manda a Idempotency-Key", "confirm, reject e reverse levam a versão em If-Match".

### api/people.test.ts — REMOVE — casos 12, remover 12
Motivo: wrappers puros (URL + método + corpo) com `fetch` mockado. O 404 → ApiProblem duplica `client.test.ts`. A regra de pessoa (CPF, duplicidade) está na API e nos schemas.
Remover: arquivo inteiro.
Cobertura: `lib/api/people.ts` descoberto (limite web).

### api/portal-access.test.ts — REMOVE — casos 3, remover 3
Motivo: mock de `apiFetch` mais `safeParse` de schema zod (teste de biblioteca).
Remover: arquivo inteiro.

### api/portal.test.ts — TRIM — casos 14, remover 5
Motivo: o portal é onde a segurança importa (isolamento CPF A x B, IP no rate limit). Ficam: os dois `parsePortalSetCookie` (TTL limitado a 2400 s), "DEF-010: repassa o x-forwarded-for…", "DEF-010: sem cabeçalho do proxy não envia…", "sem Set-Cookie do portal vira erro 500", "DELETE repassa o cookie do portal…", "lista os contratos com o cookie e valida a resposta", "detalhe codifica o id na URL…" e "POST /portal/session com o CPF…". Saem os duplicados de outros arquivos.
Remover:
- "atrás da Cloudflare, as demais chamadas do portal também levam o IP do cliente" (duplica `forwarded-for.test.ts`)
- "401 da API chega como ApiProblem" (duplica `client.test.ts`)
- "recusa CPF inválido antes de chamar a API" (é zod)
- "sem PILLA_API_URL falha" (duplica `client.test.ts`)
- "resposta fora do schema vira ApiProblem 500; corpo não JSON também" (duplica `client.test.ts`)
Observação: `getPortalPixOptions`, `createPortalPixCharge` e `notifyPortalPixCharge` não têm teste neste arquivo. Dinheiro e portal, mas só repassam; a regra está na API.

### api/problem.test.ts — TRIM — casos 5, remover 3
Motivo: `parseProblem` é o que decide a mensagem mostrada. Os casos de `ApiProblem` com `detail/code/errors` repetem o que `client.test.ts` já prova (problem+json e 502).
Remover:
- "usa detail, code e erros por campo do problem"
- "sem problem: mensagem genérica, code nulo e sem erros de campo"
- "problem sem errors: lista vazia"
Ficam os casos de `parseProblem` (incluindo o `it.each` de corpos que não são problem).

### api/search.test.ts — REMOVE — casos 3, remover 3
Motivo: wrapper (`?q=`, encode, schema rejeita). Nada de regra.
Remover: arquivo inteiro.
Cobertura: `lib/api/search.ts` descoberto (limite web).

### api/session-cookies.test.ts — TRIM — casos 4, remover 3
Motivo: fica só o que verifica os flags de segurança do cookie. O resto é mock de `cookies()` do Next.
Remover:
- "lê o valor do cookie pilla_session"
- "sem cookie devolve undefined"
- "clearSessionToken apaga o cookie"
Fica: "grava HttpOnly, Secure, Lax e Path=/ sem Max-Age".

### api/session.test.ts — TRIM — casos 5, remover 2
Motivo: `safeNextPath` (open redirect) e `redirectToLogin` são segurança. Os dois casos removidos só conferem leitura de header/mock.
Remover:
- "sem requisição não há token"
- "currentPath lê o cabeçalho next-url"
Ficam: it.each de `safeNextPath`, "redirectToLogin guarda a rota de origem codificada", "redirectToLogin sem rota (ou externa) vai para /login".

### api/settings.test.ts — REMOVE — casos 2, remover 2
Motivo: wrappers GET/PUT dos termos padrão. URL e corpo, sem regra.
Remover: arquivo inteiro.
Cobertura: `settings.ts` fica descoberto; `getPixReceiver` e `savePixReceiver` já não tinham teste.

### api/treasury.test.ts — TRIM — casos 4, remover 3
Motivo: fica só "createAccountEntry manda Idempotency-Key e corpo JSON" (idempotência de lançamento no caixa). O resto é URL/query.
Remover:
- "listAccounts chama GET /accounts" (também coberto por loans C5)
- "getAccountStatement monta a query…"
- "getTreasurySummary chama GET /treasury/summary com e sem month"
Dúvida: tesouraria é dinheiro, mas os três removidos só leem. O saldo é calculado na API.

## Arquivos — apps/web/lib

### auth-enforced.test.ts — KEEP — casos 3, remover 0
Motivo: `PILLA_AUTH_ENFORCED=false` é ignorado com `APP_ENV=production`. Segurança.

### business-days.test.ts — TRIM — casos 13, remover 4
Motivo: DEF-020 (sugestão de 1º vencimento) e feriados móveis (Corpus Christi, Carnaval, Sexta-feira Santa, base na Páscoa) são lógica real. Saem variações do mesmo ramo.
Remover:
- "steps back from Christmas (Friday) to the 24th" (duplica o feriado fixo)
- "steps back from a Sunday to Friday" (duplica o sábado)
- "crosses into the next year from a Saturday"
- "does not flag ordinary days"

### calendar-platform.test.ts — KEEP — casos 5, remover 0
Motivo: detecção de plataforma por user-agent, com ramos distintos.
Dúvida: é perto de UI (links de calendário), mas é lógica pura e barata.

### copy-text.test.ts — TRIM — casos 7, remover 3
Motivo: três casos montam stubs frágeis de jsdom (`navigator`, `execCommand`, foco do elemento) e conferem estilo do textarea de fallback.
Remover:
- "falls back where there is no navigator"
- "returns false where execCommand does not exist"
- "gives the focus back to the element that had it"

### currency-input.test.ts — TRIM — casos 18, remover 6
Motivo: máscara e `parseCentsInput` são entrada de dinheiro e ficam. `caretPosition` é posicionamento de cursor (`money-field.tsx` usa; é ajuste de UX, e o primeiro caso cobre o caminho principal). Saem os variantes do cursor e os "vazio".
Remover:
- "sem caractere antes do cursor fica no início; vazio fica em zero"
- "com zeros à esquerda removidos, o cursor vai para a posição equivalente"
- "dígitos descartados pelo limite deixam o cursor no fim do texto mascarado"
- "vazio continua vazio"
- "vazio fica vazio"
- "valor já completo não muda"
Fica "mantém o cursor depois do mesmo dígito ou vírgula após a máscara".

### date-input.test.ts — KEEP — casos 6, remover 0
Motivo: regressão do DEF-016, validação de data.

### global-search.test.ts — TRIM — casos 7, remover 2
Motivo: saem os que conferem constantes e texto de UI.
Remover:
- "usa 2 caracteres e 250 ms"
- "mensagem de nada encontrado cita a consulta (A4)"

### labels.test.ts — REMOVE — casos 4, remover 4
Motivo: confere constantes de rótulo (texto de UI). Cobre só 4 dos 7 mapas de `labels.ts`.
Remover: arquivo inteiro.

### loan-draft-preview.test.ts — TRIM — casos 12, remover 2
Motivo: a prévia do rascunho tem que bater com `generateSchedule` do backend (dinheiro), incluindo o reforço programado do PRD-005. Fica quase tudo. Saem dois cenários que repetem outros.
Remover:
- cenário "INSTALLMENT 5x a cada 15 dias" (a periodicidade já é coberta pelos demais cenários)
- "SINGLE_PAYMENT gera exatamente uma linha mesmo com installmentCount gravado diferente de 1" (duplica os cenários de SINGLE_PAYMENT)

### new-loan.test.ts — TRIM — casos 11, remover 5
Motivo: montagem do pedido em centavos (RFC-004), DEF-013 (valores sem decimais), parcela fixa e reforço programado ficam. Saem os que conferem texto de erro ou objeto de defaults.
Remover:
- "fills the default terms" (`toStrictEqual` do objeto inteiro de defaults)
- "names the installment amount when the API-side validation fails on it" (texto de erro)
- "tells which field to check" (texto de erro)
- "keeps the internal notes" (trivial)
- "normalizes decimal text without loosening the format" (`normalizeDecimalText` é de `@pilla/schemas` e já está em `packages/schemas/src/input-rules.test.ts`)

### payment-draft.test.ts — TRIM — casos 12, remover 2
Motivo: o parse do valor do pagamento e o teto de desconto (RN-D01..D03) são dinheiro e ficam.
Remover:
- "accepts the four methods" (enum, zod)
- "rejects a bad date, account and loan" (zod `paymentFieldsSchema`, coberto em schemas)
Dúvida: não confirmei se `paymentFieldsSchema` tem teste equivalente em `packages/schemas`. Se não tiver, manter o segundo.

### payment-reminders.test.ts — TRIM — casos 13, remover 3
Motivo: geração de ICS dos lembretes do portal (RF-68) e o teste de privacidade (A5) ficam. Saem os redundantes.
Remover:
- "orders by number"
- "emits one VEVENT per reminder"
- "percent-encodes the parameters" (repetido pelo parse de URL do caso anterior)

### people-action-result.test.ts — KEEP — casos 2, remover 0
Motivo: esconde o detalhe interno de erro em 5xx/desconhecido. Segurança (vazamento).

### person-filter.test.ts — KEEP — casos 5, remover 0
Motivo: regressão do DEF-014.

### portal-format.test.ts — TRIM — casos 4, remover 3
Motivo: fica "formata centavos em reais com vírgula" (o espaço NBSP é pegadinha real). O resto é formatação trivial.
Remover:
- "formata data ISO em dd/mm/aaaa"
- "tira a pontuação do CPF colado"
- "calcula o percentual pago entre 0 e 100"

### portal-overdue.test.ts — KEEP — casos 3, remover 0
Motivo: regra de negócio (Pix bloqueado com 5 dias ou mais de atraso, decisão do Joel de 30/11).

### portal-pix.test.ts — KEEP — casos 2, remover 0
Motivo: mapeia erro → resultado sem expor detalhe da API; flag `alreadyNotified` (DEF-022).

### portal-texts.test.ts — REMOVE — casos 2, remover 2
Motivo: textos de UI e listas de chaves. Contra a emenda da ADR-0017.
Remover: arquivo inteiro.

### prepayment-positions.test.ts — KEEP — casos 11, remover 0
Motivo: `positionsFromEvery` (a cada N meses → lista de posições, ADR-0005) é a mesma regra do motor para reforço programado (dinheiro). Cobre `parsePositionsText` (ordena, recusa duplicata e fora de 1..N) e `validateEveryPeriods`.
Dúvida: vários casos conferem a mensagem em pt-BR (frágil, mas curto). Se o texto mudar, ajustar o teste; não vale podar.

### rollover-scheduled.test.ts — TRIM — casos 6, remover 1
Motivo: o pedido de renegociação com reforço programado em centavos inteiros, a taxa de referência, a lista de meses do contrato de origem e a recusa de total ≤ principal ficam (dinheiro).
Remover:
- "vem vazio sem contrato de origem da modalidade" (valor padrão trivial)

### security-headers.test.ts — KEEP — casos 3, remover 0
Motivo: compara a lista de cabeçalhos de segurança (frame, nosniff, CSP, HSTS, permissions). É teste de constante, mas serve de trava contra remoção acidental de um cabeçalho.
Dúvida: pelo critério "testa constante" seria REMOVE; mantive por ser segurança. Decisão do dono.

### simulation-form.d1.test.ts — KEEP — casos 1 (it.each de 8 linhas), remover 0
Motivo: D1, nº de parcelas só com dígitos inteiros ("1e1", "0x6", "6.0", espaços…). Regressão de defeito real.

### simulation-form.d2.test.ts — KEEP — casos 1 (it.each de 6 linhas), remover 0
Motivo: D2, taxa de 0,00 a 99,99, duas casas, sem milhar. Regressão de defeito real.

### simulation-form.limits.test.ts — TRIM — casos 4, remover 2
Motivo: os limites válidos (taxa 0,01 e 99,99, parcelas 1 e 10) ficam. Os `it.each` de rejeição repetem D1/D2: parcelas inválidas usam a mesma regex do D1, e taxa fora do formato é o D2 mais o D3 do arquivo principal.
Remover:
- "rejeita parcelas" (it.each: "", "-1", "6.5", "abc", "0")
- "rejeita taxa" (it.each: "", "6", "6,3", "-1,00", "6.33", "abc")

### simulation-form.test.ts — TRIM — casos 17, remover 1
Motivo: conversão formulário → `SimulateLoanRequest` (RFC-004 §5, CA-11), juros mensais, parcela em vez de taxa (`impliedRateText`), reforços programados. É dinheiro e fica.
Remover:
- "D3 (A4): monthlyRate %j outside the format throws FormInputError" (duplica D2 e limits)
Dúvida: "recusa em pt-BR…" confere mensagens literais (frágil), mas é a regra cruzada RF-201. Mantido.

### simulation.test.ts — TRIM — casos 13, remover 4
Motivo: `simulate` (exemplo RFC-004 §5, CA-11, contrato pela parcela com taxa 8,33%) e `simulateOpenEnded` são cálculo de dinheiro e ficam. Saem mapeamentos óbvios e guardas defensivas com mensagem literal.
Remover:
- "C1 (A3): gives DAY 7 for WEEKLY" (coberto pelo CA-11 em `simulation-form.test.ts`)
- "C1 (A3): gives MONTH 1 for MONTHLY" (idem, coberto pelo exemplo RFC-004)
- "requires the fixed installment"
- "requires the installment count in a closed schedule"
Ficam os casos de BIWEEKLY e BIMONTHLY (só são cobertos aqui).

### today.test.ts — TRIM — casos 5, remover 3
Motivo: `todayInBrt` (UTC−3) é regra de data. A fronteira exata (C13) e a propriedade para todo instante (C3) bastam.
Remover:
- "C1 (A1): gives 2026-11-17 for 2026-11-18T02:30:00Z"
- "C2 (A1): gives 2026-11-17 for 2026-11-17T15:00:00Z"
- "C11 (A4): throws RangeError for an Invalid Date"

## Observações do lote
- **Clientes de API mockados (a pior categoria).** `dashboard`, `people`, `search`, `settings` e `portal-access` são só wrappers de `fetch` com mock; saem inteiros (26 casos). Em `loans`, `payments`, `portal` e `treasury` ficam só os casos de `If-Match`, `Idempotency-Key` e IP/cookie do portal. Os que saem (URL, filtros de query, 404, schema inválido) já são provados por `client.test.ts` e `packages/schemas`. Nada disso corresponde a uma API fictícia: os endpoints existem. Só que o teste confere o mock, não o servidor.
- **Teste de código-fonte frágil:** "nenhum ponto de envio no web usa versão literal" em `loans.test.ts` lê 7 arquivos TSX/ts com regex. Sai.
- **Cobertura web (85% em `lib/**`):** remover os wrappers deixa `lib/api/dashboard.ts`, `people.ts`, `search.ts`, `settings.ts` e `portal-access.ts` totalmente descobertos, e `loans/payments/portal/treasury.ts` parcialmente. A cobertura web pode cair abaixo de 85%; o dono decide baixar o limite do web ou excluir `lib/api/**` do `include`. Não rodei a cobertura para medir.
- **Texto/constante de UI** (`labels`, `portal-texts`, `global-search`, `new-loan`, `portal-format`) conflita com a emenda de 19/11 da ADR-0017.
- **Fica no web o que é lógica de dinheiro duplicada do backend** (`simulation`, `loan-draft-preview`, `payment-draft`, `new-loan`, `business-days`, `prepayment-positions`). Cuidado ao podar: esses testes protegem a prévia da tela contra divergir do motor.
- **Três arquivos pequenos da simulação** (`d1`, `d2`, `limits`) mais o `D3` do arquivo principal testam a mesma regra de taxa/parcelas em quatro lugares. Dá para juntar em um só arquivo (não é remoção de teste, só organização).
- **Sem código morto confirmado.** `caretPosition` é usado em `components/shared/money-field.tsx`. Não verifiquei o uso de todos os helpers (`payment-reminders`, `copy-text`, `calendar-platform`).
- Nenhum teste foi executado e nenhum arquivo do projeto foi editado.

---

# Lote 9 — apps/web (app, components, proxy) + e2e Playwright

Totais: arquivos 40 (KEEP 9 / TRIM 18 / REMOVE 13); casos 232 → remover 129 (55,6%)

Base: ADR-0017 emenda 19/11 (front sem teste, exceto E2E de fluxo crítico; teste só onde há lógica). `vitest.config.ts` do web: gate de 85% (não 100%), `*.tsx` de `app/` e `components/` fora da cobertura. Remover teste `.tsx` não mexe no gate. Remover teste `.ts` pode mexer, ver "Cobertura" de cada arquivo.

## Arquivos

### apps/web/app/(admin)/caixa/actions.test.ts — TRIM — casos 3, remover 2
- Motivo: mock da API + `next/cache`. Só o primeiro (chave de idempotência repassada, dinheiro) vale; os outros dois repetem schema e `people-action-result`.
- Remover: "entrada inválida volta com erro por campo e não chama a API"; "conta inexistente vira mensagem própria; erro interno não vaza".
- Cobertura: `caixa/actions.ts` é `.ts` (medido); o caso mantido cobre o caminho feliz.
- Dúvida: nenhuma.

### apps/web/app/(admin)/configuracoes/actions.test.ts — REMOVE — casos 3, remover 3
- Motivo: fiação mock-only (safeParse → API → revalidate) e texto de erro. O fluxo real (gravar vigência e manter após reload) está no e2e `settings-alerts`.
- Cobertura: `configuracoes/actions.ts` perde o único teste; checar o gate de 85% no agregado do web. Dúvida.
- Dúvida: se o gate cair, manter 1 caso ("grava a nova vigência e revalida").

### apps/web/app/(admin)/emprestimos/actions.test.ts — REMOVE — casos 10, remover 10
- Motivo: só confere que o mock foi chamado com os argumentos certos (versão/If-Match, motivo). Validação duplica `loan-actions.test.ts` e os schemas; a regra de versão e motivo é imposta pela API.
- Cobertura: `emprestimos/actions.ts` (medido) fica sem teste direto. Risco para o gate de 85%.
- Dúvida: o repasse de `If-Match` (concorrência) é só fiação; se o Joel quiser guarda, manter "ativa com a versão e revalida".

### apps/web/app/(admin)/emprestimos/error.test.tsx — REMOVE — casos 2, remover 2
- Motivo: render de UI e texto (regressão DEF-012). Front sem teste pela emenda; o `error.tsx` é trivial.
- Cobertura: `.tsx` fora do gate.
- Dúvida: DEF-012 é regressão real de defeito; o risco é baixo (componente de 10 linhas).

### apps/web/app/(admin)/pagamentos/actions.test.ts — TRIM — casos 8, remover 5
- Motivo: manter o que é regra de dinheiro: Idempotency-Key, versão na confirmação, motivo obrigatório em rejeitar/estornar.
- Remover: "prévia inválida não chama a API"; "prévia válida devolve a resposta da API; erro vira mensagem em pt-BR"; "registro inválido aponta o campo e não chama a API"; "erro da API em ação vira mensagem em pt-BR"; "cotação de quitação devolve a resposta da API; erro vira mensagem em pt-BR".
- Cobertura: restam 3 casos que passam por registrar/confirmar/rejeitar/estornar; prévia e cotação perdem teste direto (cobertas pelo e2e `payments`).
- Dúvida: sim, cobertura de `actions.ts`.

### apps/web/app/(admin)/pessoas/actions.test.ts — REMOVE — casos 9, remover 9
- Motivo: mock-only (revalidate, busca 2+ caracteres, 404 revalida). Mapeamento de erro (4xx passa, 5xx escondido) já testado em `lib/people-action-result.test.ts`; schema valida entrada.
- Cobertura: `pessoas/actions.ts` sem teste direto; risco para o gate. O e2e `people.spec` cobre o fluxo.
- Dúvida: "não vaza detalhe de erro inesperado" é segurança leve, mas duplicada pelo teste de `toActionError`.

### apps/web/app/(admin)/search/actions.test.ts — REMOVE — casos 3, remover 3
- Motivo: mock de `searchAll`; regra de 2+ caracteres é trivial, erro não vaza coberto em `people-action-result`.
- Cobertura: arquivo pequeno; impacto no gate marginal.
- Dúvida: nenhuma.

### apps/web/app/(portal)/portal/actions.test.ts — KEEP — casos 6, remover 0
- Motivo: segurança do portal. Flags do cookie (httpOnly, secure, sameSite, path /portal, maxAge), CPF só com dígitos, mapeamento 401/429/400/500, cookie apagado mesmo se a API falhar.
- Cobertura: única proteção do cookie de sessão do portal.
- Dúvida: nenhuma.

### apps/web/app/(portal)/portal/contratos/[id]/lembretes.ics/route.test.ts — TRIM — casos 9, remover 3
- Motivo: manter cabeçalhos (no-store, inline), 307 sem sessão/401 e 404 indistinguível (anti-enumeração). Os três abaixo repetem outro caso ou só conferem argumentos do mock.
- Remover: "cookie vazio conta como sem sessão"; "erro de rede também é propagado"; "passa o id e o token da sessão a getPortalLoan, e o dia de Brasília e o instante a lembretes e ao .ics".
- Cobertura: o handler segue coberto pelos 6 casos restantes.
- Dúvida: "passa o id e o token..." também prova que o token da sessão é usado; baixa chance de o teste sozinho pegar defeito.

### apps/web/app/(portal)/portal/contratos/[id]/pix-actions.test.ts — KEEP — casos 4, remover 0
- Motivo: regra de negócio e segurança. Atraso de 5 dias em outro contrato recusa a cobrança PIX; 4 dias libera; falha ao listar não gera cobrança; 401 volta ao acesso.
- Cobertura: lógica na camada web, sem equivalente em `.tsx`.
- Dúvida: conferir se a API repete a regra dos 5 dias (se repetir, rebaixar para TRIM).

### apps/web/app/(portal)/portal/sessao-vencida/route.test.ts — KEEP — casos 1, remover 0
- Motivo: apagar cookie vencido (Path=/portal, max-age=0) e redirecionar. Segurança de sessão, caso único e pequeno.
- Cobertura: única proteção do route handler.
- Dúvida: nenhuma.

### apps/web/app/login/actions.test.ts — KEEP — casos 4, remover 0
- Motivo: segurança de acesso. Campos vazios não chamam a API, 401/429, cookie de sessão e proteção contra open redirect (`next` externo `//evil.com` vai para `/`).
- Cobertura: única proteção do login do ADMIN.
- Dúvida: "401 e 429 têm mensagens próprias" é parte texto, mas o caso é único e barato.

### apps/web/components/alerts/pending-review-notice.test.ts — REMOVE — casos 3, remover 3
- Motivo: função de texto trivial ("Mostrando os N mais antigos de M"); o e2e A8 de `alerts-pending` já cobre o aviso.
- Cobertura: arquivo `.ts` pequeno; impacto marginal no gate.
- Dúvida: nenhuma.

### apps/web/components/home/forecast-data.test.ts — TRIM — casos 5, remover 2
- Motivo: manter lógica (`toForecastBars` converte centavos em reais e deixa recebido nulo em dia futuro; `parseDayFilter`; `filterBlockByDay` recontagem/total). Formatação é cosmética.
- Remover: "converte pontos-base em % com 1 casa e vírgula" (describe `formatBpsOneDecimal`); "formatDayMonth e alertsHrefForDay" (describe `datas`).
- Cobertura: `forecast-data.ts` segue coberto pelos 3 casos.
- Dúvida: nenhuma.

### apps/web/components/loan-simulation.test.tsx — REMOVE — casos 14, remover 14
- Motivo: render de UI (labels, alertas, texto). Os números do RFC-004 §5, CA-11 e 8,33% já são provados em `lib/simulation.test.ts` e `packages/finance`; DEF-021 tem causa raiz em `packages/schemas/src/input-rules.test.ts` e em `lib/simulation-form*.test.ts`. Contraria a emenda 19/11 (front sem teste).
- Cobertura: `.tsx` fora do gate.
- Dúvida: DEF-021 (regressão real) fica coberto no schema; conferir que `simulation-form.test.ts` cobre "5000"/"6.33" digitados sem formato canônico.

### apps/web/components/loans/edit-loan.test.ts — TRIM — casos 20, remover 3
- Motivo: converte formulário em corpo de PATCH/amend (reais → centavos, taxa → bps, reforços programados, DEF-021). É lógica de dinheiro, manter quase tudo.
- Remover: "C3 (A2, E10-F12): the body has only keys of updateLoanRequest, with no personId" (tautologia: o `parse` do zod já descarta chaves); "C2 (A1, E10-F12): falls back to MONTHLY for an unknown frequency" (ramo defensivo); "C2 (A1, E10-F12): fills the form from the loan detail" (já embutido no "round-trips the defaults into a PATCH body...").
- Cobertura: `edit-loan.ts` segue coberto.
- Dúvida: o segundo é fallback defensivo, remoção de baixo risco.

### apps/web/components/loans/loan-actions.test.ts — TRIM — casos 17, remover 12
- Motivo: manter validação com lógica (DEF-011: ativação só com a data; motivo obrigatório; corpo de criação e de edição). Predicados de status são gating de UI (a API impõe o estado) e as traduções de erro são texto.
- Remover: describe `showEditButton` → "rascunho sempre edita, ativo só quando a API permite e não é reforço programado"; "C4 (A3, A4, E10-F12): Ativar e Cancelar só em DRAFT"; "C5 (A5, E10-F12): traduz códigos conhecidos e esconde erro desconhecido"; "formata data e filtros"; "C1 (A1, E10-F09): renovar, renegociar, baixar e cotar só em ACTIVE"; "C3 (A3, E10-F09): traduz RENEWAL_REQUIRES_INTEREST_PAID para pt-BR"; "C4 (A3, A4, E10-F12): Editar só em DRAFT (link no detalhe e redirecionamento da rota)"; "C5 (A5, E10-F12): erros do PATCH viram texto em pt-BR e os campos recusados chegam à tela"; "Editar contrato ativo só em ACTIVE"; "mostra o motivo do bloqueio vindo da API e traduz os demais códigos" (describe ADR-0022); "Cancelar contrato só em ACTIVE e PAID_OFF"; "mostra o motivo do bloqueio vindo da API e traduz os demais códigos" (describe ADR-0025, mesmo nome do anterior).
- Manter: "valida ativação e criação"; "C4 (A4, E10-F09): valida renovação, renegociação e baixa (motivo obrigatório)"; "C5 (A5, E10-F12): accepts a valid create body and ignores an issue that names no field"; "valida o corpo da edição"; "exige o motivo".
- Cobertura: `loan-actions.ts` é `.ts` medido; as funções de predicado e tradução perdem teste e podem derrubar o gate de 85%. Dúvida.
- Dúvida: se o gate cair, devolver 1 caso de predicados.

### apps/web/components/loans/rollover-preview.test.ts — KEEP — casos 2, remover 0
- Motivo: aritmética de dinheiro (renovação leva só o principal; renegociação leva o saldo inteiro e capitaliza juros e encargos, D8/RN-C17).
- Cobertura: única cobertura de `rollover-preview.ts`.
- Dúvida: replica a conta da API (prévia no front); se a API já devolver o preview, a prévia local e o teste ficam obsoletos.

### apps/web/components/payment-form.test.tsx — REMOVE — casos 10, remover 10
- Motivo: render de formulário e textos de bloqueio. A API impõe `LOAN_CLOSED_FOR_PAYMENTS` e o e2e `payments` cobre o caminho feliz.
- Cobertura: `.tsx` fora do gate.
- Dúvida: "registers the RFC-004 payment" é o único teste unitário que confere o payload com a chave de idempotência. Se quiser guarda, manter só esse.

### apps/web/components/payments/payment-actions.test.ts — TRIM — casos 4, remover 2
- Motivo: manter o contrato sucessor repassado e o erro desconhecido que não vaza.
- Remover: o `it.each` de `toPaymentActionError` (9 códigos → texto pt-BR); "aceita DRAFT, ACTIVE e WRITTEN_OFF" (gating de UI, RN-R09, a API impõe).
- Cobertura: `payment-actions.ts` segue coberto pelos 2 casos.
- Dúvida: `acceptsPayment` reflete uma regra de negócio, mas a API a impõe.

### apps/web/components/people/brazilian-states.test.ts — REMOVE — casos 2, remover 2
- Motivo: testa constante (27 UFs, siglas de 2 letras).
- Cobertura: constante sem lógica.
- Dúvida: nenhuma.

### apps/web/components/people/format.test.ts — TRIM — casos 15, remover 10
- Motivo: `formatCpf` e `formatPhone` são formatação trivial. Manter `formatPortalAccessDate` (data civil de Brasília) e `portalSwitchState` (regra de ligar/desligar).
- Remover: describe `formatCpf`: "formata 11 dígitos", "aceita CPF já mascarado", "nulo vira traço", "sem 11 dígitos devolve o original"; describe `formatPhone`: "celular de 11 dígitos", "fixo de 10 dígitos", "ignora máscara existente", "E.164 brasileiro perde o +55", "inválido devolve o original"; describe `formatPortalAccessDate`: "data inválida volta sem mudança".
- Cobertura: `format.ts` é medido; as funções de CPF e telefone ficam sem teste e podem pesar no gate.
- Dúvida: sim, o gate. Se cair, manter "celular de 11 dígitos" e "formata 11 dígitos".

### apps/web/components/people/masks.test.ts — TRIM — casos 8, remover 5
- Motivo: manter só o que vai para o fio (validação de CPF, telefone → E.164, chave PIX por tipo; DEF-017/018). Máscaras de exibição são cosméticas.
- Remover: describe `máscaras` → "CPF desde o primeiro dígito", "CNPJ", "telefone fixo, celular e E.164", "CEP"; describe `validação` → "CEP". Os nomes "CPF" e "CEP" se repetem entre os dois describes, então cite pelo describe.
- Cobertura: `masks.ts` perde teste das funções de máscara; validação de PIX também vive em `packages/schemas`.
- Dúvida: sim, gate.

### apps/web/components/people/person-form-request.test.ts — TRIM — casos 7, remover 2
- Motivo: manter formato do fio (CPF só com dígitos, opcionais vazios fora, E.164, null na edição com versão). Erros por campo são do zod.
- Remover: "devolve erro por campo"; "edição inválida devolve erro por campo".
- Cobertura: segue coberto pelos 5 casos.
- Dúvida: nenhuma.

### apps/web/components/settings/default-terms-values.test.ts — TRIM — casos 5, remover 1
- Motivo: parse de dinheiro e taxa com vírgula/milhar (os `it.each` de formatos recusados e de 100000/123456789 centavos são o que importa).
- Remover: "aponta o campo fora do formato" (mensagem por campo, repetida pelo `it.each` "recusa %s").
- Cobertura: segue coberto.
- Dúvida: baixa.

### apps/web/components/treasury/entry-actions.test.ts — REMOVE — casos 2, remover 2
- Motivo: tradução de erro em texto; o não-vazamento já é testado em `lib/people-action-result.test.ts`.
- Cobertura: arquivo `.ts` minúsculo.
- Dúvida: nenhuma.

### apps/web/components/treasury/treasury-format.test.ts — REMOVE — casos 2, remover 2
- Motivo: formatação trivial; envolve `formatReais` de `packages/finance`, que tem teste próprio.
- Cobertura: marginal.
- Dúvida: é exibição de dinheiro. Conservador: manter só "formata centavos com sinal em reais".

### apps/web/e2e/alerts-pending.e2e.ts — TRIM — casos 8, remover 6
- Motivo: tela de leitura do bloco de pendentes. Manter o fluxo principal (aparece, linka o contrato, some ao confirmar) e o total vindo da resposta. O resto é aparência (badge, rótulos, ordem, vazio) ou duplicado. O caso A8 cria 201 pagamentos (timeout de 240 s) para provar um aviso já coberto por `pending-review-notice.test.ts`.
- Remover: "E13-F03C A3: without pending payments the block shows (0), R$ 0,00 and the empty text"; "E13-F03C A4: a pending payment of a DRAFT contract shows the badge, an ACTIVE one does not"; "E13-F03C A5: shows the label of each payment method"; "E13-F03C A6: several pending payments follow the order of the API, oldest first"; "E13-F03C A7: a confirmed payment leaves the block and the title shrinks" (o primeiro caso já cobre A7); "E13-F03C A8 (C9): with 201 pending payments the block warns about the 200 oldest...".
- Cobertura: e2e roda só local, fora do CI.
- Dúvida: **obsolescência**: `createDraft` usa `getByLabel("Cliente").selectOption(...)` e data ISO, mas `new-loan-form.tsx` agora usa `PersonCombobox` (role combobox) e data DD/MM/AAAA. Provável quebra (não executado).

### apps/web/e2e/auth.e2e.ts — TRIM — casos 4, remover 1
- Motivo: fluxo de segurança: redirecionar para /login com `next`, senha errada sem cookie, Sair encerra a sessão. Rodam só em `PILLA_E2E_AUTH=1`.
- Remover: "C4: the storageState from globalSetup opens /pessoas without a new login" (testa o encanamento do globalSetup, não o produto).
- Cobertura: `proxy.test.ts` e `login/actions.test.ts` cobrem o unitário; este é o único E2E de auth.
- Dúvida: nenhuma.

### apps/web/e2e/home.e2e.ts — REMOVE — casos 1, remover 1
- Motivo: smoke (título e item de menu). Qualquer outro spec carrega a home e o menu.
- Cobertura: nenhuma lógica.
- Dúvida: nenhuma.

### apps/web/e2e/loan-simulation.e2e.ts — REMOVE — casos 2, remover 2
- Motivo: /emprestimos/simular é front puro (sem API) e repete `lib/simulation.test.ts` e o teste de componente (RFC-004 §5, data passada).
- Cobertura: números cobertos em `lib/simulation.test.ts` e `packages/finance`.
- Dúvida: baixa.

### apps/web/e2e/loans-scheduled-prepayment.e2e.ts — KEEP — casos 1, remover 0
- Motivo: único E2E da modalidade de reforço programado: prévia (9,98% a.m., R$ 15.990,00), ativação e parcelas de R$ 2.000/3.330 com a coluna Reforço. Já usa o combobox de Cliente e a data DD/MM/AAAA, ou seja, está atualizado com a UI.
- Cobertura: valores também em `packages/finance`; aqui é o fluxo ponta a ponta.
- Dúvida: sim, os valores duplicam a camada finance; fica pelo valor de fluxo crítico de dinheiro.

### apps/web/e2e/loans.e2e.ts — KEEP — casos 4, remover 0
- Motivo: fluxo crítico, contra API real, sem mock: criar, editar, ativar (6 parcelas), cancelar, baixar com motivo, cotar quitação e recusar renovação com juros em atraso.
- Cobertura: base do ciclo de vida do contrato.
- Dúvida: **precisa conserto**: `createDraft` usa `getByLabel("Cliente").selectOption({label})` e preenche o 1º vencimento em ISO; a tela atual usa combobox e DD/MM/AAAA (como no spec de reforço programado). Provável quebra.

### apps/web/e2e/payments.e2e.ts — TRIM — casos 4, remover 2
- Motivo: fluxo crítico de dinheiro: registrar, conferir, confirmar, estornar e quitar. Manter os dois primeiros.
- Remover: "refuses an amount above the balance and registers nothing"; "registers a payment on a DRAFT loan, refuses to confirm it and confirms after activation" (regras da API, já testadas lá; casos de borda).
- Cobertura: e2e local; `payments` na API cobre as regras.
- Dúvida: remoção supõe cobertura equivalente na API (não conferida neste lote). **Obsolescência**: mesmo `createDraft` com `selectOption` e data ISO, provável quebra.

### apps/web/e2e/people.spec.ts — TRIM — casos 7, remover 1
- Motivo: CRUD de pessoas contra a API real, em série. Manter; o erro de CPF repetido é integridade de dados.
- Remover: "nenhum erro de console no fluxo" (catch-all).
- Cobertura: o spec usa o sufixo `.spec.ts`, diferente dos outros (`.e2e.ts`); o config casa os dois.
- Dúvida: o CRUD de pessoas é pouco crítico; poderia reduzir a 3 casos (criar+indicador, CPF repetido, PIX). Mantido por prudência.

### apps/web/e2e/portal-access.e2e.ts — KEEP — casos 1, remover 0
- Motivo: segurança de acesso. O ADMIN liga e desliga o acesso na ficha e o cliente sente na hora: sem acesso o CPF é recusado, a sessão cai e há log de auditoria PORTAL_ACCESS_ENABLED/DISABLED. Só roda com `PILLA_E2E_AUTH=1`.
- Cobertura: único E2E desse fluxo.
- Dúvida: nenhuma.

### apps/web/e2e/portal.e2e.ts — TRIM — casos 5, remover 2
- Motivo: portal de ponta a ponta: isolamento entre clientes, CPF fora do HTML/URL, mensagem igual para CPF desconhecido e sem acesso, limite de 10 por minuto. Segurança, manter.
- Remover: "E15-F07A A2: this file uses no fixed wait and builds its own data through the API" (meta-teste que lê o próprio fonte); "E15-F07A A4: runs without any admin login (the portal access is set through the API without a session)" (encanamento).
- Cobertura: unitários do portal ficam em `portal/actions.test.ts`.
- Dúvida: "E15-F07A A1 (passo 6, CA-09b)" bate só na API (sem UI), então provavelmente repete o teste de rate limit da API; avaliar remover se existir.

### apps/web/e2e/settings-alerts.e2e.ts — TRIM — casos 9, remover 6
- Motivo: manter o que é dinheiro/regra: gravar nova multa e ela persistir; contrato criado antes da mudança mantém a multa antiga (CA-10); alertas de hoje/semana/atraso com link para o contrato. O resto é aparência e menu.
- Remover: "E13-F03A A6: opens with the current values in the table format and the fixed notice"; "E13-F03A A9: the Configurações menu item leads to /configuracoes and marks the active route"; "E13-F03B A1: shows the title, the reference date and the three blocks in order"; "E13-F03B A2: each block title carries the count and the total of the response, and the rows are its items"; "E13-F03B A5: an empty block shows its empty text and a block with items does not"; "E13-F03B A7: the Alertas menu item is marked as the active route and the console stays clean".
- Cobertura: e2e local.
- Dúvida: **obsolescência**: `createDraft` com `selectOption` e data ISO, provável quebra.

### apps/web/e2e/treasury.e2e.ts — TRIM — casos 3, remover 1
- Motivo: aporte, retirada, ajuste e o fluxo desembolso → recebimento → estorno chegando ao caixa pelo outbox (único E2E desse caminho). Dinheiro, manter.
- Remover: "requires a reason on an adjustment and refuses a zero amount" (validação de campo, duplicada por schema e API).
- Cobertura: e2e local.
- Dúvida: **obsolescência**: o 3º caso cria contrato com `selectOption` e data ISO; provável quebra.

### apps/web/proxy.test.ts — KEEP — casos 5, remover 0
- Motivo: portão de auth do admin: sem cookie vai para /login com `next` (preserva a query), caminhos abertos (login, portal, _next, estáticos), cookie deixa passar, `PILLA_AUTH_ENFORCED=false` não redireciona.
- Cobertura: única cobertura do `proxy.ts`.
- Dúvida: algumas linhas do `it.each` de caminhos abertos (ícones) são redundantes, mas baratas.

## Observações do lote

1. **Mocks obsoletos: nenhum.** Os e2e não usam `page.route`/mock; todos falam com a API real (3101) e criam dados pela API. O comentário do `playwright.config.ts` ("pessoas e contratos falam com a API real, o resto usa mock") está desatualizado.
2. **E2E provavelmente quebrados pela UI.** O formulário de novo contrato (`new-loan-form.tsx`) usa `PersonCombobox` (role combobox) e data `DD/MM/AAAA`. `loans.e2e.ts`, `payments.e2e.ts`, `settings-alerts.e2e.ts`, `alerts-pending.e2e.ts` e o 3º caso de `treasury.e2e.ts` ainda usam `getByLabel("Cliente").selectOption(...)` e data ISO. Só `loans-scheduled-prepayment.e2e.ts` está atualizado. Não executei (leitura apenas); vale rodar `pnpm --filter @pilla/web e2e` local uma vez e corrigir o helper `createDraft` (poderia ir para `e2e/support`, hoje duplicado em 5 arquivos). E2E não roda no CI (só `verify:static`), então a quebra passa despercebida.
3. **Maior redução:** os `actions.test.ts` de `app/(admin)` e os de `components/*-actions.test.ts` são mock-only (confere chamada e texto) e duplicados por schemas, `people-action-result.test.ts` e pela API. Os testes `.tsx` (`loan-simulation`, `payment-form`, `error`) contrariam a emenda do ADR-0017 e não pesam no gate.
4. **Cobertura:** o gate do web é 85% agregado. Remover os `actions.test.ts` e os de `loan-actions`/`format`/`masks` tira cobertura de `.ts` medidos. Antes de aplicar, rodar a cobertura do web uma vez. Se cair de 85%, devolver 1 caso por arquivo (sugestões nas Dúvidas). Remover os `.tsx` e os e2e não afeta o gate.
5. **Manter (segurança/dinheiro):** `proxy.test.ts`, `login/actions.test.ts` (open redirect), portal (`actions`, `sessao-vencida`, `lembretes.ics`, `pix-actions`), `rollover-preview`, `edit-loan`, `person-form-request`, e os e2e `auth`, `portal-access`, `portal`, `loans`, `payments`, `treasury`, `loans-scheduled-prepayment`.
6. DEF-021: a causa raiz está em `packages/schemas/src/input-rules.ts` (+ teste); os testes web de DEF-021 (`loan-simulation.test.tsx` e o caso em `edit-loan.test.ts`) são secundários. Mantive o de `edit-loan.test.ts` (converte dinheiro).
