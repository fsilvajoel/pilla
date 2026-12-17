# Auditoria de cards e planos — 12/12/2026

Escopo desta revisão: `docs/plano/**`; evidência comparada com código e testes do worktree. Nenhum status foi inferido
somente de uma proposta, de arquivo de teste ainda não executado ou de estado antigo do harness.

## Inventário

Na leitura inicial havia 304 arquivos neste diretório: 18 manifestos YAML com 234 entradas de cartão (incluindo os
manifestos V2 de E8 e E16), 97 diretórios de feature e documentos transversais (planos de épico, pendências, decisões,
cache de issues e histórico). Há planos de feature para E4-F02/F04, E5-F01..05, E6-F01..02, E7-F01..04,
E9-F01..13, E10-F01..12, E11-F01..07, E12-F01..06, E13-F01/F02A/F02B/F03A/F03B/F03C/F04A/F04B,
E14-F01..07, E15-F01..F07B, E16-F01..06, E17-F01..06, E18-F01..F07 e E19-F01..04. E18-F07 já estava no plano do
épico e no código, mas não tinha diretório/plano próprio; o plano foi criado nesta revisão, totalizando 98 diretórios
de feature. E0–E3 e E8 são catalogados por YAML, sem diretórios por feature. `D5/plano.md` é o único diretório de plano
que não é feature. Não existem manifestos `E17.yaml`, `E18.yaml` ou `E19.yaml`; os planos por feature desses épicos
servem como inventário existente, mas nenhum cartão ausente foi fabricado nesta revisão.

Os 234 cartões de manifestos estão distribuídos assim:

| Manifesto | Cartões |
|---|---:|
| E0, E1, E2, E3 | 9, 22, 24, 6 |
| E4, E4-F04, E5, E6, E7 | 5, 2, 16, 9, 16 |
| E9, E10, E11, E12, E13, E14, E15 | 19, 22, 17, 14, 13, 13, 13 |
| V2-E8, V2-E16 | 3, 11 |

O diretório agora contém 306 arquivos: os 304 inventariados inicialmente, o plano faltante de E18-F07 e este relatório.

## Resultado por épico

| Escopo | Resultado no código e testes | Tratamento do status |
|---|---|---|
| E0–E3 | Registro histórico diz E0/E1 concluídas e os cartões E0–E2 executados; `pnpm verify` cobre atualmente a base. | Preservado como histórico; não reabrir cartões antigos nem tratar harness suspenso como gate atual. |
| E4-F02/F04, E5-F01..05, E6-F01..02, E7-F01..04 | Os `estado.json` registram implementação e revisão concluídas; o código e os testes estão presentes. | Mantidos concluídos; a suíte global desta revisão teve uma falha de timeout não relacionada a esses cartões (detalhe abaixo). |
| E9-F01..13 | Módulos de pessoas e telas estão no código; estados antigos mantêm revisão/gates pendentes do harness. | Implementação existente; revisão histórica pendente não foi falsamente convertida em `done`. |
| E10-F01..12 | Módulo de empréstimos, rotas e telas presentes. E10-F08/F09/F10/F12 ainda registram revisão visual ou de harness pendente; há E2E para empréstimos. | Implementação existente, mas o relatório não declara revisão visual/E2E como executada nesta rodada. |
| E11-F01..07 | Pagamentos, testes HTTP e E2E estão no código. E11-F05 conserva `needs_input` por não haver teste de tela, conforme a exceção ADR-0017. | Implementação existente; manter revisão/manual pendente onde registrado. |
| E12-F01..06 | Tesouraria, telas e `apps/web/e2e/treasury.e2e.ts` existem. Os estados registram uma falha E2E histórica de 24/11 e F06 sem execução verde. | Não marcar F05/F06 validadas: `pnpm verify` não roda Playwright; reexecução é item 3 abaixo. |
| E13-F01/F02A/F02B/F03A/F03B/F03C/F04A/F04B | Features e testes indicados pelos `estado.json` estão no código. | Implementação presente; não apagar falhas/gates históricos nem afirmar E2E visual novo. |
| E14-F01..07 | Autenticação, telas e `apps/web/e2e/auth.e2e.ts` existem. F06/F07 ainda registram revisão final pendente. | Código presente; execução atual do modo autenticado não foi feita nesta revisão. |
| E15-F01..06 | Schemas, API e portal/admin estão implementados e cobertos por testes. | Implementadas; revisões visuais/gates antigos continuam sendo histórico, não execução atual. |
| E15-F07A/F07B | `portal.e2e.ts` e `portal-access.e2e.ts` existem. F07A descrevia 30/31 embora E15 D4 e a implementação sejam 10/11. F07B A2 é implementado pelo cartão, mas não tem teste de componente nem cenário E2E. | F07A alinhada a 10 tentativas/11ª recusada. F07B não é declarada integralmente validada: execução autenticada A1 e teste A2 permanecem abertos. |
| E16-F01..06 | `V2-E16.yaml` e `estado.v2.json` representam trabalho adiado; não existe módulo `apps/api/src/imports`. | Pendente/V2, não implementada e fora das filas MVP. |
| E17-F01..06 | Endpoints forecast/portfolio/search, painel e busca existem. Há testes HTTP para os três endpoints e testes de clientes de API/busca. | Implementadas. Os textos “nenhum código existe” em F01/F02/F05 foram corrigidos; ausência de teste visual permanece explícita. |
| E18-F01..F05, F07 | Domínio Pix, APIs, configuração, portal e testes correspondentes existem. F06 foi substituída por F07. O app bancário ainda não foi exercitado nesta revisão. | Implementação e testes de código presentes; aceitação manual do BR Code ainda pendente, portanto não chamar de operacionalmente concluída. Plano ausente de F07 adicionado. |
| E19-F02..04 | Gerador `.ics`/Google, rota e bloco de lembretes estão no código e têm testes. | Implementadas. |
| E19-F01 | A feature é uma prova manual em aparelhos reais, sem alteração de código; não há evidência da matriz preenchida. | Pendente; não confundir telas prontas com validação em iOS/Android. |

### Evidência usada

- `pnpm verify:static` passou (lint, typecheck, dependências, schemas e demais checks estáticos). Na execução de
  `pnpm verify` no `main` atualizado, 1.957 testes da API foram reportados como aprovados, assim como finance,
  schemas e web, mas o worker foi encerrado com `SIGKILL` durante `health.controller.test.ts` (3/4 testes reportados);
  portanto, a suíte completa não terminou com sucesso. A execução isolada desse arquivo, mesmo com timeout de teste
  aumentado para 30 s, também terminou com `SIGKILL` após 490,99 s, novamente com 3/4 testes reportados. Uma tentativa
  anterior de executar C22 excedeu o timeout padrão de 5 s. A causa do encerramento não foi determinada; não se afirma
  OOM nem falha funcional do endpoint com base nesse resultado. Os testes focados das expectativas de health em
  `app.test.ts` (6) e `admin-session.guard.test.ts` (14) haviam passado em execuções isoladas anteriores. Na repetição
  conjunta mais recente, `app.test.ts` teve 4/6 testes aprovados e dois expiraram no limite padrão de 5 s; o worker de
  `admin-session.guard.test.ts` foi encerrado com `SIGKILL`. Essa repetição também não permite concluir que haja falha
  funcional nos testes de expectativa de versão.
- E17: `apps/api/src/lending/http/dashboard-{forecast,portfolio}.http.test.ts`,
  `apps/api/src/core/http/search.http.test.ts`, `apps/web/lib/api/dashboard.test.ts`,
  `apps/web/lib/api/search.test.ts` e `apps/web/lib/global-search.test.ts`.
- E18-F07: testes em `apps/api/src/payments/{http,application,infra}/` relativos a pix receiver/portal Pix e
  `packages/schemas/src/api/payments/pix-receiver.test.ts`. Roteiro de aceitação bancária ainda aberto em E18.
- E19: `apps/web/lib/payment-reminders.test.ts` e
  `apps/web/app/(portal)/portal/contratos/[id]/lembretes.ics/route.test.ts`.
- E15-F07B: fonte do E2E em `apps/web/e2e/portal-access.e2e.ts`; o cartão de UI está em
  `apps/web/components/people/portal-access-card.tsx`. Presença de fonte não prova execução ou cobertura de A2.

## Próximos 10 itens

São trabalho futuro, não tarefas concluídas. Os critérios abaixo são condições explícitas de fechamento.

1. **Executar E15-F07B/A1 no modo autenticado.** Rodar o Playwright com `PILLA_E2E_AUTH=1` contra a pilha real.
   **Conclui quando:** fluxo liga/desliga o acesso, sessão do cliente cai, auditoria contém ambas as ações e não há
   erro no console.
2. **Cobrir E15-F07B/A2 sem CPF.** Criar teste isolado de componente/estado (sem semear diretamente o banco) para
   cartão, texto e chave desligada/desabilitada. **Conclui quando:** teste falha se o texto ou estado acessível deixar
   de corresponder ao critério, e passa na suíte web.
3. **Reexecutar o E2E E12-F06.** Rodar `apps/web/e2e/treasury.e2e.ts`, incluindo lançamento, ativação, pagamento e
   estorno. **Conclui quando:** todos os fluxos passam na pilha real; registrar/ajustar o motivo da falha histórica de
   24/11, sem assumir que ela ainda reproduz.
4. **Configurar recebedor de teste E18.** Aplicar migrações e cadastrar em Configurações chave aleatória, nome e cidade
   descartáveis. **Conclui quando:** GET/PUT persistem a configuração e a tela exibe o valor salvo sem dado pessoal
   real.
5. **Validar BR Code em banco.** Criar cobrança pequena no portal e colar/ler o código num app bancário. **Conclui
   quando:** banco reconhece recebedor, valor e identificador corretos antes de qualquer pagamento.
6. **Validar aviso e confirmação E18.** Cliente envia “Já paguei”; ADMIN confere origem Portal/txid e confirma.
   **Conclui quando:** antes da confirmação o saldo não muda e, depois, parcela, saldo e caixa refletem exatamente
   uma alocação.
7. **Validar rejeição e nova cobrança E18.** Rejeitar o aviso no ADMIN e voltar ao portal. **Conclui quando:** cobrança
   recusada não altera o saldo e o portal volta a oferecer Pix, sem duplicação de pagamento.
8. **Executar matriz iPhone de E19-F01.** Safari e Chrome, incluindo navegador interno do WhatsApp; anotar importação
   de eventos, datas, alarmes e repetição. **Conclui quando:** cada combinação da matriz tem resultado observável e
   nenhum evento inclui dado pessoal/financeiro.
9. **Executar matriz Android de E19-F01.** Chrome e Samsung Internet com Google Agenda e Samsung Calendar, incluindo
   WhatsApp. **Conclui quando:** caminho `.ics`/Google é confirmado ou a decisão de D5 é alterada por evidência; eventos
   têm datas certas e comportamento duplicado registrado.
10. **Fechar E19-F01 e repetir validação.** Registrar resultados e caminho escolhido em `docs/plano/E19.md`; se o teste
    revelar falha de rota/cookie, implementar e retestar o fallback Blob previsto em F01. **Conclui quando:** critérios
    A1–A4 de F01 têm evidência, nenhum cenário de contrato quitado/sessão vencida falha e `pnpm verify` fica verde.

## Limites desta auditoria

Revisão estática do worktree e execução de `pnpm verify`; não executa E2E autenticado, deploy, staging, banco/app
bancário nem aparelhos reais. Não altera decisões em ADR, OpenSpec, `docs/dev/` ou documentação fora de
`docs/plano/**`. Os estados antigos do harness foram preservados onde representam revisão manual, E2E não executado ou
gate histórico; não se deduz conclusão de uma proposta ou só da existência do arquivo.
