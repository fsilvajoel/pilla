# Plano E13-F04B: E2E dos pagamentos pendentes de conferência

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-20 e RF-50, ADR-0017, `docs/plano/E11.md`, `docs/plano/E13-F03C/plano.md`, `docs/plano/E13-F02B/plano.md`. Arquivo `apps/web/e2e/alerts-pending.e2e.ts`.

## Dependência
F03C, F04A e a E11-T04 (`POST /payments`). Para confirmar o pagamento no passo final usa `POST /payments/{id}/confirm` da E11-F03 pela API; se a rota não existir quando a feature rodar, o passo "confirmar e sumir do bloco" fica fora e volta com a E11-F03.

## Escopo

Entra:
- Criar e ativar um contrato pela tela (pessoa "Ana Souza", primeiro vencimento hoje, desembolso há 30 dias).
- Registrar um pagamento (R$ 100,00, PIX) no contrato ativo via `POST /payments` (contexto de request do Playwright, resposta 201 com status `PENDING_REVIEW`) e ver a linha em "Pagamentos pendentes de conferência", com pessoa, valor e link do contrato; o link leva a `/emprestimos/{id}`.
- O pagamento pendente ainda não abate a parcela em "Vencendo hoje".
- Confirmar o pagamento pela API (`If-Match` com a versão, resposta 200 `CONFIRMED`) e ver a linha sair do bloco, enquanto a parcela de "Vencendo hoje" mostra o novo valor em aberto (antes menos R$ 100,00).

Fora: formulário de pagamento e fila de conferência da E11 (E2E da E11-F06); cenários de muitos pendentes (Q1) e do selo de rascunho, que ficam na F04B só se o Joel pedir (hoje cobertos por teste de API, F02B C8 e C15).

Cartões: `docs/plano/E13.yaml` (E13-T13).

## Contrato
Spec `apps/web/e2e/alerts-pending.e2e.ts` com 1 teste (`lists a registered payment in the pending review block and drops it once confirmed`), rodado por `pnpm --filter @pilla/web e2e`. Sem código de produção.

## Arquivos de produção
Nenhum: feature só de E2E (`sources`, `domainSources` e `exemptSources` vazios).

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| corpo do `POST /payments` | `loanId`, `accountId`, `paidAt` (hoje em Brasília), `amountCents` 10000, `method` PIX | 1 centavo | saldo do contrato | contrato inexistente | 4xx do catálogo (RFC-004 §6) | E11-F02 |
| `If-Match` do confirm | versão do pagamento | - | - | ausente ou antiga | 409 `VERSION_CONFLICT` | RFC-004 §6 |
| conta | conta ativa "Conta principal" do seed | - | - | conta inativa | 4xx | E12 |

## Riscos
- Depende de a E11-F03 estar pronta para o passo final.
- Estado compartilhado: a linha é localizada pelo número do contrato criado no teste; outros pendentes no banco não interferem.
- Execução não confirmada verde nesta máquina (mesmo limite da F04A).

## Dependências
F03C, F04A, E11-T04 e E11-F03 (confirmar), E10-T18.

## Critérios de aceite

### A1: pendente aparece no bloco
- entrada: pagamento registrado via `POST /payments` em contrato ativo; abrir `/alertas`
- domínio: corpo da tabela
- saída: uma linha no bloco com pessoa "Ana Souza", "R$ 100,00" e o link do contrato
- erro: nenhum
- fonte: RF-50; RF-20
- camada: e2e

### A2: pendente não abate a parcela
- entrada: a mesma tela de A1
- domínio: parcela de hoje
- saída: o valor em aberto da parcela em "Vencendo hoje" é maior que o pagamento (não foi abatido)
- erro: nenhum
- fonte: F02A A5
- camada: e2e

### A3: o link leva ao contrato
- entrada: clicar no número do contrato na linha pendente
- domínio: `loanId`
- saída: URL `/emprestimos/{id}`
- erro: nenhum
- fonte: RF-50
- camada: e2e

### A4: confirmar tira do bloco e abate a parcela
- entrada: `POST /payments/{id}/confirm` com `If-Match` e recarga de `/alertas`
- domínio: pagamento pendente
- saída: 200 `CONFIRMED`; nenhuma linha pendente do contrato; o aberto da parcela = antes menos o valor pago
- erro: nenhum
- fonte: RF-20; F02B A6
- camada: e2e

### A5: console limpo
- entrada: todo o fluxo
- domínio: -
- saída: nenhum erro de console
- erro: nenhum
- fonte: ADR-0017
- camada: e2e

## Cenários
- C1 (A1, e2e): pagamento registrado aparece no bloco com pessoa e valor.
- C2 (A2, e2e): aberto da parcela maior que o pagamento enquanto pendente.
- C3 (A3, e2e): link leva ao contrato.
- C4 (A4, e2e): confirmado, sai do bloco e o aberto cai no valor pago.
- C5 (A5, e2e): console sem erro.

## Arquivos de teste previstos
- `apps/web/e2e/alerts-pending.e2e.ts` (camada e2e; nenhum teste unitário)

## Pendências
- nenhuma própria. Herda a Q1 da F03C só se o Joel quiser E2E do teto; hoje fora.
