# Plano E13-F04A: E2E de parâmetros e alertas de parcelas

Refinamento funcional (1b) em 24/11, rodada 1. Referências: PRD-001 RF-40, RF-41, RF-50 e CA-10, ADR-0017 (emenda: só E2E cobre tela), `docs/plano/E13.md`, `docs/plano/E13-F03A/plano.md`, `docs/plano/E13-F03B/plano.md`, `docs/plano/E10-F10/plano.md`. Playwright contra API e Postgres reais (compose up, migrate, seed), arquivo `apps/web/e2e/settings-alerts.e2e.ts`.

## Dependência
F03A, F03B e a infra de E2E da E10-T18. Não depende da E11.

## Escopo

Entra:
- Parâmetros: abrir `/configuracoes`, ver os termos do seed (formato `0,00`, carência inteira), alterar a multa, salvar, recarregar e ver o novo valor; restaurar no fim (também em caso de falha, `finally`).
- CA-10: contrato criado antes da mudança mantém a multa antiga na edição do rascunho; o novo contrato vem pré-preenchido com o novo padrão (RF-41) e o criado depois mostra a multa nova.
- Alertas: contratos ativados com parcela vencendo hoje, na semana e atrasada aparecem cada um no seu bloco; a atrasada mostra dias ("5 dias de atraso") e encargos maiores que zero; as linhas levam ao contrato.
- Datas calculadas em relação a hoje em Brasília dentro do próprio teste; nunca fixas.

Fora: bloco de pendentes (F04B); teste de tela de componente (ADR-0017, emenda).

Cartões: `docs/plano/E13.yaml` (E13-T06).

## Contrato
Spec `apps/web/e2e/settings-alerts.e2e.ts` com 3 testes (`shows the seeded terms...`, `CA-10: ...`, `lists installments due today, this week and overdue...`), rodado por `pnpm --filter @pilla/web e2e`. Sem código de produção.

## Arquivos de produção
Nenhum: feature só de E2E (`sources`, `domainSources` e `exemptSources` vazios, como a E12-F06).

## Domínio das entradas

| Entrada | Formato aceito | Mínimo | Máximo | Exemplos rejeitados | Erro esperado | Fonte |
|---|---|---|---|---|---|---|
| multa digitada | `^\d+,\d{2}$`, diferente da atual | "0,00" | "100,00" | "2" | erro de formato no campo | F03A |
| datas dos vencimentos | hoje em Brasília + 0, + 3 e - 5 dias | - | - | datas fixas no código | - | RF-50; E10 D11 |
| ambiente | API, Postgres e web no ar com o seed | - | - | contratos sobrando de outros specs | os specs filtram a linha pelo número do contrato criado | E10-T18 |

## Riscos
- Estado compartilhado com outros specs: o spec lê o valor original e restaura em `finally`; as linhas são localizadas pelo número do contrato do teste.
- Virada de dia durante a execução: datas calculadas uma vez no início do teste.
- Execução ainda não confirmada verde nesta máquina (5 GB); `docs/plano/E12-estado-pendencias.md` registra o mesmo limite para os E2E da E12.

## Dependências
F03A, F03B, E10-T18 (infra de E2E, contratos de apoio).

## Critérios de aceite

### A1: parâmetros do seed na tela
- entrada: abrir `/configuracoes`
- domínio: seed
- saída: multa, mora e taxa em `0,00`, carência em inteiro e passo em `0,00`
- erro: nenhum
- fonte: RF-40
- camada: e2e

### A2: nova multa sobrevive ao reload
- entrada: alterar a multa, salvar, recarregar
- domínio: multa diferente da atual
- saída: o campo mostra a nova multa; no fim os parâmetros voltam ao original
- erro: nenhum
- fonte: RF-40; E13-F01 A3
- camada: e2e

### A3: CA-10 e RF-41
- entrada: criar contrato antes e outro depois de mudar a multa
- domínio: multa nova
- saída: o novo contrato nasce pré-preenchido com a multa nova; o contrato antigo mantém a original; o novo mostra a nova
- erro: nenhum
- fonte: RF-41; RN-C12; CA-10
- camada: e2e

### A4: parcelas nos blocos certos
- entrada: três contratos ativados: parcela vencendo hoje, em 3 dias e 5 dias atrás
- domínio: datas relativas a hoje em Brasília
- saída: cada contrato em uma única linha do seu bloco (Vencendo hoje, Vencendo na semana, Atrasadas), com pessoa e vencimento dd/mm/aaaa
- erro: nenhum
- fonte: RF-50
- camada: e2e

### A5: atrasada com dias e encargos
- entrada: a parcela atrasada de A4
- domínio: carência padrão 0
- saída: "5 dias de atraso" e encargos diferentes de R$ 0,00
- erro: nenhum
- fonte: RF-50; RN-E01
- camada: e2e

### A6: links levam ao contrato
- entrada: clicar no número do contrato nas linhas de hoje e atrasada
- domínio: `loanId`
- saída: URL do detalhe do contrato correspondente
- erro: nenhum
- fonte: RF-50
- camada: e2e

### A7: limpeza e console
- entrada: fim de cada teste, com ou sem falha
- domínio: -
- saída: parâmetros restaurados; nenhum erro de console
- erro: nenhum
- fonte: ADR-0017
- camada: e2e

## Cenários
- C1 (A1, e2e): termos do seed no formato esperado.
- C2 (A2, e2e): salvar a multa e ver o valor após reload, restaurando no fim.
- C3 (A3, e2e): contrato antes e depois da mudança (CA-10).
- C4 (A4, e2e): hoje, semana e atrasada nos blocos certos.
- C5 (A5, e2e): atraso de 5 dias e encargos maiores que zero.
- C6 (A6, e2e): links levam ao contrato.
- C7 (A7, e2e): `finally` restaura; console sem erro.

## Arquivos de teste previstos
- `apps/web/e2e/settings-alerts.e2e.ts` (camada e2e; "nenhum" teste unitário)

## Pendências
- nenhuma.
