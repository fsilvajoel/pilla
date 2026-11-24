# E14-F06: tela de login e proteção das rotas no web

Plano da feature. Cartão: E14-T11 (implementação; sem teste de tela nesta fase, E13 D10). Referências: PRD-001 RN-A01 e RN-A05, ADR-0011, ADR-0013, RFC-004 §3, `docs/plano/E14.md` D4 e D12.

## Escopo

Entra:
- `app/login/page.tsx` (fora do grupo `(admin)`): campos "Usuário" e "Senha" com rótulo, botão "Entrar", erro genérico. Server action em `app/login/actions.ts`: chama `POST /auth/admin/login` repassando `X-Forwarded-For`, copia o valor de `pilla_session` para um cookie do Next (HttpOnly, Secure, SameSite=Lax, Path=/) e redireciona para `next` se for caminho interno, senão para `/`.
- `app/(admin)/layout.tsx`: chama `GET /auth/me`; sem sessão redireciona para `/login?next=<caminho>`; passa o nome ao `AdminShell`.
- `lib/api/client.ts`: repassa o cookie em toda chamada; 401 redireciona para `/login`.
- `AdminShell`: nome do admin e botão "Sair" (server action: `POST /auth/admin/logout`, apaga o cookie do Next, vai para `/login`).

Dentro: `apps/web/proxy.ts` (D12 reaberta: redireciona sem cookie; a API segue valendo). Fora: "lembrar de mim"; troca de senha pela tela; portal do cliente.

## Domínio das entradas

| Situação | Tela | Fonte |
|---|---|---|
| campos vazios | `required` barra no navegador; se chegar vazio, "Usuário ou senha inválidos." sem chamar a API | `adminLoginRequest` |
| 401 da API | "Usuário ou senha inválidos." | D5 |
| 429 da API | "Muitas tentativas. Aguarde um minuto." | D6 |
| 5xx ou API fora do ar | "Não foi possível entrar agora. Tente novamente." | `app/login/actions.ts` |
| `next` externo (`//x`, `http:`) | ignorado, vai para `/` | D12 (open redirect) |

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada. Fora do fluxo de feature (ADR-0017, emenda de 19/11): os
critérios são a lista da revisão visual; a lógica da action tem teste próprio (`app/login/actions.test.ts`) e o fluxo
é exercitado pelo e2e da F07.

### A1: tela de login acessível
- entrada: abrir `/login` sem sessão.
- domínio: teclado e leitor de tela.
- saída: campos "Usuário" e "Senha" com rótulo (`autocomplete` username/current-password, `maxLength` 100/200), botão "Entrar"; área de erro com `role="alert"`.
- erro: nenhum.
- fonte: RN-A01; ADR-0013.
- camada: visual

### A2: login certo
- entrada: usuário e senha válidos, com e sem `?next=`.
- domínio: `next` interno, externo (`//x`, `http:`, `\`) e ausente.
- saída: a action chama `POST /auth/admin/login` repassando `X-Forwarded-For`, grava o cookie `pilla_session` do Next (HttpOnly, SameSite=Lax, Path=/, sem Max-Age; Secure conforme o ambiente) e vai para o `next` interno ou `/`.
- erro: `next` externo é ignorado (vai para `/`).
- fonte: D4; D12.
- camada: unit (`actions.test.ts`) e e2e (F07)

### A3: credencial errada e limite
- entrada: senha errada; muitas tentativas.
- domínio: 401; 429.
- saída: "Usuário ou senha inválidos." (401) e "Muitas tentativas. Aguarde um minuto." (429); a senha não volta preenchida.
- erro: nenhum.
- fonte: D5; D6.
- camada: unit (`actions.test.ts`) e visual

### A4: rota do admin sem sessão
- entrada: abrir `/pessoas?search=x` sem cookie; e com cookie vencido.
- domínio: sem cookie (barrado no `proxy.ts`); cookie inválido (barrado no layout por 401 de `GET /auth/me`).
- saída: vai para `/login?next=%2Fpessoas%3Fsearch%3Dx`; `/login`, `/portal` e arquivos estáticos não são barrados.
- erro: nenhum.
- fonte: RN-A05; D12.
- camada: e2e (F07)

### A5: sair
- entrada: clicar "Sair" no `AdminShell`.
- domínio: API de pé; API fora do ar.
- saída: `POST /auth/admin/logout`, apaga o cookie do Next e vai para `/login`.
- erro: com a API fora, o cookie é apagado mas a falha sobe e aparece a tela de erro em vez de ir para `/login`: **DEF-009**.
- fonte: RN-A01; D4.
- camada: e2e (F07) e visual

### A6: carregando e API indisponível
- entrada: enviar o login com a API lenta; e com a API fora ou devolvendo 5xx.
- domínio: envio em andamento; falha que não é 401/429.
- saída: botão "Entrando..." enquanto envia; na falha, "Não foi possível entrar agora. Tente novamente." e o formulário continua na tela.
- erro: nenhum.
- fonte: `app/login/actions.ts` (o done do E14-T11 não cita esses estados; o refino os acrescenta).
- camada: unit (`actions.test.ts`) e visual

### A7: autenticação desligada em desenvolvimento
- entrada: `PILLA_AUTH_ENFORCED=false` e nenhuma sessão.
- domínio: só desenvolvimento.
- saída: o `proxy.ts` não redireciona; o layout segue com o usuário "dev" quando `/auth/me` devolve 401.
- erro: nenhum.
- fonte: D14.
- camada: visual

## Casos de teste
Sem teste unitário de tela (E13 D10). O comportamento é provado pelo e2e da F07 (C1 a C3).

## Riscos
- Admin já logado que abre `/login` vê o formulário (não é mandado para `/`). Pendência de PM.
- Cookie `Secure` em `next dev` sem HTTPS: navegadores aceitam em `localhost`; confirmar no e2e.
- Mocks dos e2e existentes: o layout passa a chamar `/auth/me`; F07 cobre.

## Dependências
F02 (rotas) e F03 (guard; sem ele as rotas seguem abertas e a proteção não é provada).
