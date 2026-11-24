# Refinamento funcional E9-F11

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** dos testes (commit 01cecb3). A feature não tinha `plano.md`; escrevi o plano ligando
A1 a A7 aos 7 testes de `apps/web/e2e/people.spec.ts` e ao `done` do cartão E9-T22. Só leitura; nenhum teste rodado.
A revisão de testes abaixo (B1, I1 a I4) continua valendo; nada dela foi alterado.

## Requisitos
- [x] Plano criado com A1 a A7 (camada e2e), um por teste.
- [x] O `done` do E9-T22 está todo coberto por algum A<n>.
- [x] Estados vazio, carregando e erro: fora do e2e; ficam na revisão visual de F08, F09 e F10 (erro: DEF-008).

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T22 | ok | ver revisão de testes abaixo |

## Veredito
ajustado (rodada 1): o plano não existia.

## Mudanças
- plano.md criado. O teste de console ignora erros "status of 409" (esperados no caso de CPF repetido).

## Pendências de PM
- nenhuma.

---

# Revisão dos testes E9-F11 (etapa `testReview`)

revisor: Claude Sonnet (revisão independente, 24/11/2026). Só leitura; nenhum código ou teste alterado.
arquivos: `apps/web/e2e/people.spec.ts`, `apps/web/playwright.config.ts` (E9-T22, commit 01cecb3). A feature não tem `plano.md`; os critérios são os do `done` do cartão E9-T22 em `docs/plano/E9.yaml`.

## Veredito: needs_changes (1 bloqueante, 4 importantes)

## Cobertura do `done` do E9-T22
| Item do `done` | Teste | Situação |
|---|---|---|
| criar pessoa com indicador | "cria pessoa com indicador e abre a ficha": escolhe o indicador "Ana" do seed, confere URL com UUID, título e link do indicador | coberto |
| achar pelo CPF | "acha a pessoa pelo CPF na lista": busca, `search=` na URL, linha com o nome | coberto |
| dois endereços e troca do principal | "adiciona dois endereços e troca o principal": badge "Principal" passa de Rua Um para Rua Dois e some da primeira | coberto |
| uma chave PIX | "adiciona uma chave PIX": `/^CPF: ddd.ddd.ddd-dd/` na lista | coberto, ver I3 |
| editar o telefone e ver na ficha | "edita o telefone e vê na ficha" | coberto, ver I3 |
| CPF repetido mostra erro no campo | "CPF repetido mostra o erro no campo": `aria-invalid` e permanece em `/pessoas/nova` | coberto |
| sem erros de console | último teste, filtrando o 409 esperado | coberto, ver nit |

O fluxo é o certo, usa API e Postgres reais (sem mock) e CPF único por execução. Seletores semânticos (label, role, nome) na maior parte.

## Achados
### Bloqueante
- **B1: a spec não faz login e a configuração não desliga a autenticação.** Desde a E14, `apps/web/proxy.ts` redireciona toda rota do admin sem cookie `pilla_session` para `/login` quando `authEnforced()` é verdadeiro (padrão; `.env.example:47` traz `PILLA_AUTH_ENFORCED=true`), e a API devolve 401 sem sessão. `people.spec.ts` abre `/pessoas/nova` direto e `playwright.config.ts` só repassa `PILLA_API_PORT` e `PILLA_API_URL`, sem `PILLA_AUTH_ENFORCED=false` para a API nem para o `next dev`. Com o `.env` padrão a spec falha no primeiro `goto`. Isso, somado a "spec nunca executada" (reconciliação de 23/11), significa que nada prova que o fluxo passa. Correção proposta: ou (a) um `test.beforeAll` de login pelo `/login` reaproveitando `storageState` com o admin do `db:seed-admin`, ou (b) `env: { PILLA_AUTH_ENFORCED: "false" }` nos dois `webServer`, documentado no cabeçalho da spec. Depois, rodar `pnpm --filter @pilla/web e2e` uma vez e registrar o resultado no estado.

### Importante
- **I1: dependência oculta do seed.** O primeiro teste digita "Ana" e clica no primeiro resultado; só funciona se `db:seed` tiver rodado ("Ana Souza", `scripts/seed.mts:43`) e continua verdadeiro só enquanto não houver outra "Ana" antes. Correção: criar o indicador pela API no `beforeAll` com nome único e buscar por ele, e conferir o nome exato do indicador na ficha (`getByRole("link", { name: /Ana/ })` casa qualquer link com "Ana").
- **I2: acoplamento ao CSS.** `page.locator("div.border.rounded-lg", ...)` depende de classes Tailwind; qualquer ajuste visual quebra a spec sem mudar comportamento. Correção: `data-testid`/`role="listitem"` ou `getByRole` com nome acessível no cartão de endereço.
- **I3: asserções fracas em PIX e telefone.** O PIX só confere que existe algum texto `CPF: ddd.ddd.ddd-dd`, não que seja o CPF digitado nem que o `type` escolhido tenha sido o padrão por acaso. O telefone usa `getByText("912345678")` (substring do número cru, porque `formatPhone` devolve o `+55...` sem máscara quando tem 13 dígitos), o que passaria mesmo com o telefone antigo caso ele contivesse a sequência. Correção: esperar `CPF: ${formatado do cpf}` e o telefone novo exato dentro do `dt` "Telefone" (`getByText("+5511912345678", { exact: true })`).
- **I4: dados de teste sem limpeza.** Cada execução deixa pessoa, endereços e chave no banco de dev; só o CPF é único. Correção: remover pela API no `afterAll` (ou usar banco efêmero no `webServer`).

### Nit
- O regex `/Salvar|Adicionar|Criar/` do botão do diálogo pode casar mais de um botão (modo estrito do Playwright falha). Usar o nome exato do botão.
- O teste de console depende de `test.describe.configure({ mode: "serial" })` e do array global; se um teste anterior falha, ele é pulado e o erro de console passa despercebido. Registrar os erros num fixture com `afterEach`.
- O filtro `/status of 409/` depende do texto em inglês do Chromium.
- O erro do CPF repetido confere só `aria-invalid`, não a mensagem visível (para o usuário ler).
- Não há refinamento nem `plano.md`; os critérios vêm só do cartão. Para fechar a feature convém registrar A1..An e cenários.

## Para aprovar
Resolver B1, executar a spec e registrar o resultado verde; tratar I1 a I4.

## Atualização (24/11)
- `apps/web/playwright.config.ts` agora define `PILLA_AUTH_ENFORCED=false` e uma `PILLA_ACCESS_HASH_KEY` de teste (>= 32 caracteres) nos dois `webServer` (api e web), para a spec não depender de login.
- **O e2e ainda NÃO foi executado** (portas 3000/3001 do app de dev e a máquina em uso). O resultado verde segue pendente; I1 a I4 continuam abertos.
- I1 a I4 tratados no código (24/11), spec ainda NÃO executada: (I1) indicador criado pela API no `beforeAll` com nome único, sem depender do seed "Ana", e o link da ficha confere o nome exato; (I2) `div.border.rounded-lg` trocado por `data-testid` (`address-card`, `pix-card`, `person-phone`, adicionados aos componentes); (I3) PIX confere `CPF: <cpf digitado com máscara>` em um único cartão e o telefone confere o valor novo exato; botão do diálogo agora é `Adicionar` exato (nit). (I4, parcial) o `afterAll` apaga endereços e chaves PIX da pessoa; a API não tem exclusão de pessoa, então as duas pessoas de teste (nome e CPF únicos) permanecem no banco de dev. O resultado verde do e2e continua pendente (agente de fechamento).
