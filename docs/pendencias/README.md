# Pendências: defeitos e decisões de PM

Registro único do que está aberto ou foi decidido fora do fluxo normal das features. Substitui `docs/defeitos/` e as
pendências de PM por épico (`docs/plano/E10-pendencias-pm.md`, `E11-pendencias-pm.md`, `E13-pendencias-pm.md`, e as
perguntas de PM do `E12-estado-pendencias.md`). A fila geral do refinamento (`docs/plano/pendencias-pm.md`,
`pm_queue` do harness) continua para as perguntas de E5 a E9, E12 (resolvidas), E14 e E15; as de E16 foram copiadas
para cá.

## IDs

- `DEF-001`..`DEF-020`: defeitos (workflow defeito, no repositório `harness-ada`). Os antigos `D1`..`D7`,
  na mesma ordem (D1 vira DEF-001, e assim por diante).
- `DEC-E<n>-<nn>`: decisão de PM do épico `E<n>`, numerada na ordem em que aparece (ex.: `DEC-E12-01` = antigo "D7" da
  E12, perda bruta x abatida).
- O ID "D7" era ambíguo: defeito do milhar em Configurações (agora DEF-007), decisão de PM da E12 (agora DEC-E12-01) e a
  seção "D7. Painel" do `docs/plano/E12.md` (texto do plano, mantida como está).
- Status: `aberto` (falta definir ou corrigir), `aguardando-joel` (pergunta pronta, com padrão sugerido, esperando o ok
  do Joel), `fechado`. O status da tabela é sempre igual ao do arquivo. Gate: `pnpm check:pendencias`.

| ID | Tipo | Épico/Feature | Título | Status | Decide | Padrão sugerido | Arquivo |
|---|---|---|---|---|---|---|---|
| DEF-001 | defeito | E6 / E6-F01 | Número de parcelas aceita "1e1" e espaços | fechado | orquestrador | correção (severidade baixa) | [DEF-001.md](DEF-001.md) |
| DEF-002 | defeito | E6 / E6-F01 | Taxa mensal aceita milhar e não tem teto | fechado | orquestrador | correção (severidade baixa) | [DEF-002.md](DEF-002.md) |
| DEF-003 | defeito | E6 / E6-F01 | Taxa fora do formato sem teste de rejeição (A4) | fechado | orquestrador | correção (severidade baixa) | [DEF-003.md](DEF-003.md) |
| DEF-004 | defeito | E5 / E5-F02 | Achados baixos da revisão final da E5-F02 | fechado | orquestrador | correção (severidade baixa) | [DEF-004.md](DEF-004.md) |
| DEF-005 | defeito | E5 / E5-F05 | Cursor da lista de pessoas usa toLowerCase() do JS, mas o banco ordena por lower() do Postgres | fechado | orquestrador | correção (severidade média) | [DEF-005.md](DEF-005.md) |
| DEF-006 | defeito | E12 / E12-F01..F05 | Achados baixos da revisão final da E12 | fechado | orquestrador; PM em DEC-E12-01/02 | correção (severidade baixa) | [DEF-006.md](DEF-006.md) |
| DEF-007 | defeito | E13 / E13-F03A | Configurações recusa valor de milhar ao reabrir | fechado | orquestrador | correção (severidade baixa) | [DEF-007.md](DEF-007.md) |
| DEF-008 | defeito | E9 / E9-F08..F10 | Telas de pessoas sem estado de erro (falta error.tsx) | fechado | orquestrador | correção (severidade média) | [DEF-008.md](DEF-008.md) |
| DEF-009 | defeito | E14 / E14-F06 | "Sair" com a API fora do ar mostra a tela de erro | fechado | orquestrador | correção (severidade baixa) | [DEF-009.md](DEF-009.md) |
| DEF-010 | defeito | E15 / E15-F02, E15-F05A | Portal não repassa o IP do cliente; limite de tentativas vira global | fechado | orquestrador | correção (severidade média) | [DEF-010.md](DEF-010.md) |
| DEF-011 | defeito | E10 / E10-F04 | Ativação de renovação/renegociação não herda a conta da origem | fechado | orquestrador | correção (severidade média) | [DEF-011.md](DEF-011.md) |
| DEF-012 | defeito | E10 / E10-F08 | Telas de empréstimos sem estado de erro (falta error.tsx) | fechado | orquestrador | correção (severidade média) | [DEF-012.md](DEF-012.md) |
| DEF-013 | defeito | E10 / novo contrato | Criar contrato diz que faltam dados com o formulário completo | fechado | orquestrador | correção (severidade alta) | [DEF-013.md](DEF-013.md) |
| DEF-014 | defeito | E10 / novo contrato | Campo cliente não aceita digitação | fechado | orquestrador | correção (severidade baixa) | [DEF-014.md](DEF-014.md) |
| DEF-015 | defeito | E13 / caixa | Valor 1000 recusado no lançamento; erro não revalida no blur | fechado | orquestrador | correção (severidade alta) | [DEF-015.md](DEF-015.md) |
| DEF-016 | defeito | Geral | Calendário fora do padrão da UI; nascimento fora do DD/MM/AAAA | fechado | orquestrador | correção (severidade alta) | [DEF-016.md](DEF-016.md) |
| DEF-017 | defeito | E9 / pessoa nova | Máscaras e verificação de CPF, telefone e CEP | fechado | orquestrador | correção (severidade média) | [DEF-017.md](DEF-017.md) |
| DEF-018 | defeito | E9 / pessoas | Chave PIX sem validação por tipo | fechado | orquestrador | correção (severidade média) | [DEF-018.md](DEF-018.md) |
| DEF-019 | defeito | Geral | Menus sem contraste com a área útil | fechado | orquestrador | correção (severidade baixa) | [DEF-019.md](DEF-019.md) |
| DEF-020 | defeito | E10 / novo contrato | Atalho D+30 no 1º vencimento (dia útil) | fechado | orquestrador | correção (severidade baixa) | [DEF-020.md](DEF-020.md) |
| DEF-022 | defeito | E18 / E18-F04 | Portal mostra "em conferência" para aviso Pix já conferido | fechado | orquestrador | correção (severidade baixa) | [DEF-022.md](DEF-022.md) |
| DEC-E10-01 | decisão | E10 / E10-F04 | Conta na ativação de renovação e renegociação | fechado | Joel (PM) | b) herdar a conta do contrato de origem | [DEC-E10-01.md](DEC-E10-01.md) |
| DEC-E10-02 | decisão | E10 / E10-F03, E10-F12 | Trocar a pessoa de um rascunho | fechado | Joel (PM) | a) não trocar (cancela e cria outro) | [DEC-E10-02.md](DEC-E10-02.md) |
| DEC-E10-03 | decisão | E10 / E10-F03 | PATCH sem `If-Match` | fechado | Joel (PM) | b) 409 `VERSION_CONFLICT` | [DEC-E10-03.md](DEC-E10-03.md) |
| DEC-E10-04 | decisão | E10 / E10-F05 | Ordenação e tamanho da lista de contratos | fechado | Joel (PM) | a) mais recentes primeiro, 20 por página | [DEC-E10-04.md](DEC-E10-04.md) |
| DEC-E10-05 | decisão | E10 / E10-F09 | Confirmação da baixa como perda | fechado | Joel (PM) | b) motivo mais caixa de confirmação | [DEC-E10-05.md](DEC-E10-05.md) |
| DEC-E10-06 | decisão | E10 / E10-F03, E6-F02 | Contrato pelo valor da parcela e cadastro retroativo | aguardando-joel | Joel (PM) | a) Simular segue desembolsando hoje e diz o motivo; retroativo pelo Novo contrato | [DEC-E10-06.md](DEC-E10-06.md) |
| DEC-E10-07 | decisão | E10 / cancelamento de contrato (ADR-0025) | Quais contratos cancelar e o que fazer com aviso em conferência | aguardando-joel | Joel | b) ACTIVE e PAID_OFF sem origem nem sucessor; rejeitar avisos em conferência | [DEC-E10-07.md](DEC-E10-07.md) |
| DEC-E11-01 | decisão | E11 / E11-F03 | Quem confere o pagamento | fechado | Joel (PM) | a) qualquer ADMIN confirma qualquer pendente | [DEC-E11-01.md](DEC-E11-01.md) |
| DEC-E11-02 | decisão | E11 / E11-F04 | Estornar fora de ordem | fechado | Joel (PM) | a) sim, só o bloqueio de sucessor (RN-R11) vale | [DEC-E11-02.md](DEC-E11-02.md) |
| DEC-E11-03 | decisão | E11 / E11-F05 | Confirmar vários de uma vez | fechado | Joel (PM) | a) um a um | [DEC-E11-03.md](DEC-E11-03.md) |
| DEC-E13-01 | decisão | E13 / E13-F02B, E13-F03C | Teto de 200 pendentes no painel | fechado | Joel (PM) | b) manter 200 e avisar na tela | [DEC-E13-01.md](DEC-E13-01.md) |
| DEC-E13-02 | decisão | E13 / E13-F02A, E13-F03B | Ordem das linhas do painel | fechado | Joel (PM) | a) por urgência de cada bloco (já aplicado) | [DEC-E13-02.md](DEC-E13-02.md) |
| DEC-E13-03 | decisão | E13 / E13-F02B | Pendente de contrato encerrado ou cancelado no painel | fechado | Joel (PM) | a) continua aparecendo | [DEC-E13-03.md](DEC-E13-03.md) |
| DEC-E12-01 | decisão | E12 / E12-F04 | Perdas: bruta ou abatida do principal recuperado (antigo "D7" de PM) | fechado | Joel (PM) | nenhum nos docs (código atual: abatida) | [DEC-E12-01.md](DEC-E12-01.md) |
| DEC-E12-02 | decisão | E12 / E12-F05, E12-F06 | E2E da E12-F06 deixado de fora | fechado | Joel (PM) | nenhum nos docs | [DEC-E12-02.md](DEC-E12-02.md) |
| DEC-E16-01 | decisão | E16 / E16-F02 | Colunas do CSV da planilha e rejeição de linha (E16-T03) | fechado | Joel (PM) | a) colunas sugeridas em `E16.md` D3; rejeitar só sem nome, valor ou data | [DEC-E16-01.md](DEC-E16-01.md) |
| DEC-E16-02 | decisão | E16 / E16-F04 | Evitar duplicidade na importação (E16-T04) | fechado | Joel (PM) | a) nunca casar por nome com pessoa existente | [DEC-E16-02.md](DEC-E16-02.md) |
| DEC-E16-03 | decisão | E16 / E16-F03 | Número do contrato importado (E16-T05) | fechado | Joel (PM) | a) sequência anual do ano de `data_contrato` | [DEC-E16-03.md](DEC-E16-03.md) |
| DEC-E16-04 | decisão | E16 / E16-F03 | Método e data do pagamento consolidado importado (E16-T06) | fechado | Joel (PM) | a) `CASH`; sem data, hoje com motivo `PAID_DATE_MISSING` | [DEC-E16-04.md](DEC-E16-04.md) |
| DEC-E16-05 | decisão | E16 / E16-F02 | Tolerância do cronograma da planilha (E16-T07) | fechado | Joel (PM) | a) 0 centavo | [DEC-E16-05.md](DEC-E16-05.md) |
| DEC-E90-01 | decisão | pós-MVP / encargos | Arredondamento dos encargos ao passo de R$ 5 e encargos escondidos na tela | fechado | Joel (PM) | a) manter RN-C03 | [DEC-E90-01.md](DEC-E90-01.md) |
| DEC-E9-01 | decisão | E9 / E9-F06, E9-F01 | `skipped` em `tests` conta como done? | fechado | Joel (PM) | nenhum nos docs | [DEC-E9-01.md](DEC-E9-01.md) |
| DEC-E91-01 | decisão | E91 / RFC-006 | Padrões adotados em "Juros mensais com reforço" | aguardando-joel | Joel (PM) | os adotados | [DEC-E91-01.md](DEC-E91-01.md) |
| DEC-E14-01 | decisão | E14 / E14-F04 | `loans.created_by`: ator real e automações | fechado | Joel (PM) | nenhum nos docs (plano: `adminUserId`) | [DEC-E14-01.md](DEC-E14-01.md) |
| DEC-E14-02 | decisão | E14 / E14-F03 | Tipo do `@CurrentActor()`: opcional ou obrigatório | fechado | Joel (PM) | nenhum nos docs (código: `RequestActor / undefined`) | [DEC-E14-02.md](DEC-E14-02.md) |
