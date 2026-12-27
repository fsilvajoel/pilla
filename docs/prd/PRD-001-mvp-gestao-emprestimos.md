# PRD-001 — MVP de gestão de empréstimos

| Campo | Valor |
|---|---|
| Status | Aprovado |
| Dono | Joel |
| Criado | 2026-11-14 |
| Relacionados | [RFC-001](../rfc/RFC-001-dominios-e-integracao.md), [RFC-002](../rfc/RFC-002-motor-de-calculo-financeiro.md), [Legal](../legal/pontos-legais.md) |

---

## 1. Contexto e problema

Hoje os empréstimos são controlados em uma planilha (mantida **fora** do repositório, por conter dados pessoais). Nela, valores como saldo, total e situação são digitados à mão, o que gerou:

- saldo positivo em algumas linhas e negativo em outras;
- total que não bate com a taxa informada (3.000 × 10% × 4 = 4.200, mas a planilha registra 4.000);
- renovações ("re-emprestado") registradas repetindo a linha a cada mês, sem vínculo entre elas;
- vencimento em texto livre ("Dia 15", "10 e 30", "início mês");
- valor recebido como um número único, sem saber quando, como e com que comprovante cada valor entrou;
- situação expressa por cor da linha e por observações ("3 de 6", "quitado em 02/10").

O cliente não tem como consultar a própria situação sem perguntar.

## 2. Objetivo

1. **Produto:** gerenciar empréstimos de ponta a ponta (clientes, contratos, parcelas, pagamentos, capital) com números sempre corretos e rastreáveis, e dar ao cliente uma visão clara do próprio contrato.
2. **Estudo:** servir de prova de conceito de arquitetura escalável e sólida: domínios bem separados, reúso máximo, decisões documentadas (ver [ADR-0001](../adr/0001-registrar-decisoes-em-adr-rfc-prd.md)).

**Princípio:** o sistema guarda **fatos** (contrato firmado, pagamento recebido, aporte feito). Tudo que é **consequência** (saldo, atraso, encargos, % comprometido, status de parcela) é **calculado** ([ADR-0005](../adr/0005-valores-derivados.md)).

## 3. Usuários (personas)

| Papel | Quem | Precisa |
|---|---|---|
| **ADMIN** (gerenciador) | Joel / operador | cadastrar, emprestar, registrar pagamentos, ver capital e atrasos |
| **CLIENTE** | tomador do empréstimo | ver **só os próprios** contratos: datas, valores, parcelas, o que pagou, o que falta, se está atrasado |

## 4. Escopo

### No MVP
- Cadastro de pessoas, endereços, chaves PIX e indicação.
- Contratos nas modalidades: parcelado com juros simples, parcela única, só juros, personalizado (para histórico). Só juros vira **juros mensais (com reforço)** (aprovado em 09/12/2026, [RFC-006](../rfc/RFC-006-juros-mensais-com-reforco.md)).
- Vencimento: 1º vencimento + periodicidade (a cada N dias ou N meses) negociados.
- Encargos de atraso (multa + juros de mora) **configuráveis em formulário**.
- Renovação (sem limite de renovações).
- Quitação antecipada, com **desconto opcional em reais** concedido pelo ADMIN (RF-24, RN-D; decisão de 09/12/2026, [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md)).
- Pagamentos com método, comprovante, conferência e estorno.
- Conta base (tesouraria) com extrato e indicadores.
- Portal do cliente (somente leitura, exceto a cobrança Pix, RF-65 a RF-67).
- ~~Importação do histórico da planilha.~~ **V2 (24/11/2026): fora do MVP**; lançamentos manuais no primeiro momento.

### Fora do MVP (futuro)
| Item | Observação |
|---|---|
| **Score / risco** | módulo à parte, plugável por eventos ([ADR-0009](../adr/0009-funcionalidades-opcionais-como-modulos.md)) |
| Datas fixas irregulares no mês (ex.: sempre dia 10 e dia 30) | coberto em parte por "a cada 15 dias"; datas fixas exatas ficam para depois |
| Limite de renovações | |
| **Atendimento por WhatsApp** (bot): cliente consulta status, envia comprovante e o pagamento é registrado automaticamente | próximo módulo previsto; arquitetura já preparada (RFC-001 §9, RFC-003 §5) |
| Cobrança automática (lembretes), boleto/integração bancária | |
| Cliente enviar comprovante pelo portal | |
| Um pagamento cobrindo vários contratos | |
| Relatórios avançados | |
| **v1.1** Tela do ADMIN "atualização de pagamento por contrato": dados do cliente, lista de pagamentos do contrato, check "assinado pelo admin", upload/visualização do comprovante (com a RN-R06) e "atualizado em" automático exibido no portal | intenção e pendências em [decisoes-2026-11-19](../plano/decisoes-2026-11-19.md); no MVP vale a E7-F04 (form simples, **sem comprovante**, §3) |

## 5. Requisitos funcionais

IDs estáveis: agentes devem citá-los em commits/PRs.

### Pessoas
- **RF-01** ADMIN cadastra/edita pessoa (nome, CPF, telefone, e-mail, nascimento, observações).
- **RF-02** ADMIN cadastra endereços (um principal) e chaves PIX (uma principal).
- **RF-03** ADMIN registra quem indicou a pessoa.
- **RF-04** ADMIN vê a ficha da pessoa: contratos, pagamentos, situação, indicados.
- **RF-05** *(Aprovado em 09/12/2026, RFC-006)* Na ficha, contrato de juros mensais tem o selo "juros mensais".

### Contratos
- **RF-10** ADMIN **simula** um empréstimo (principal, taxa, nº de parcelas, modalidade, data do 1º vencimento e periodicidade negociadas) e vê total, parcelas e cronograma, sem gravar.
  - Esboço da tela (MVP, simples): [telas/simulacao-contrato.png](telas/simulacao-contrato.png)
- **RF-11** ADMIN cria contrato a partir da simulação (status RASCUNHO).
- **RF-12** ADMIN ativa o contrato registrando o desembolso (data e conta de origem).
- **RF-13** ADMIN renova contrato (paga juros do período, principal segue em novo contrato).
- **RF-14** ADMIN renegocia contrato (novas condições em novo contrato).
- **RF-15** ADMIN registra quitação antecipada (valor = saldo devedor integral; com desconto opcional, RF-24).
- **RF-16** ADMIN baixa contrato como perda (com justificativa).
- **RF-17** ADMIN cancela contrato em RASCUNHO.
- **RF-18** ADMIN vê cronograma com situação de cada parcela e encargos calculados.
- **RF-19** *(Aprovado em 09/12/2026, RFC-006)* ADMIN simula e cria contrato de **juros mensais (com reforço)**: principal, taxa, parcela fixa, periodicidade, 1º vencimento e base de juros (saldo atual ou dívida base), vendo as duas bases lado a lado (parcelas, juros totais, quitação prevista). O detalhe mostra o cartão "Juros mensais" e o histórico de reforços.

### Recebimentos
- **RF-20** ADMIN registra pagamento: contrato, data, valor, método (PIX, BOLETO, ESPÉCIE, TRANSFERÊNCIA), conta de destino. Comprovante (arquivo): **v1.1**, fora do MVP ([decisoes-2026-11-19](../plano/decisoes-2026-11-19.md) §3).
- **RF-21** ADMIN confere e confirma pagamento pendente.
- **RF-22** ADMIN estorna pagamento confirmado (com justificativa).
- **RF-23** Ao registrar, o sistema mostra como o valor será distribuído (encargos, juros, principal, por parcela) antes de confirmar.
- **RF-24** (09/12/2026, [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md)) ADMIN concede **desconto na quitação antecipada**: em "Registrar pagamento", a caixa "Dar desconto" (desmarcada, campos escondidos) abre "Valor do desconto" (R$) e "Motivo"; o "Valor" passa a ser calculado (devido na data − desconto) e a prévia mostra devido, desconto, a pagar e saldo zero. Regras RN-D; detalhe técnico na [RFC-007](../rfc/RFC-007-desconto-na-quitacao.md).
- **RF-25** *(Aprovado em 09/12/2026, RFC-006)* ADMIN registra **reforço** (pagamento do tipo reforço) em contrato de juros mensais, com atalhos de valor e a tabela antes/depois; segue conferência, confirmação e estorno como qualquer pagamento.
- **RF-26** *(Aprovado em 09/12/2026, RFC-006)* ADMIN simula um reforço sem gravar: quanto paga de parcela vencida, quanto abate do principal, juros e amortização por período antes/depois, parcelas restantes, data de quitação, juros futuros e a partir de qual parcela vale.

### Tesouraria
- **RF-30** ADMIN registra aporte, retirada e ajuste (ajuste exige justificativa).
- **RF-31** ADMIN vê extrato da conta.
- **RF-32** ADMIN vê painel: caixa, capital emprestado, % comprometido, % disponível, juros recebidos, previsão de recebimento do mês.

### Parâmetros
- **RF-40** ADMIN edita, em formulário, os **parâmetros padrão**: multa por atraso (%), juros de mora (% ao mês), dias de carência, taxa de juros sugerida, passo de arredondamento (padrão R$ 5).
- **RF-41** No formulário de contrato, os parâmetros vêm preenchidos com o padrão e podem ser ajustados **antes da ativação**.

### Painel do dia (ADMIN)
- **RF-50** Parcelas vencendo hoje e na semana; parcelas atrasadas (com dias e encargos); pagamentos pendentes de conferência.
- **RF-51** *(Aprovado em 09/12/2026, RFC-006)* Home: juros recorrentes por mês dos contratos de juros mensais (com a quantidade), reforços no mês e lista de contratos só juros há mais de 6 meses sem reforço.

### Portal do cliente
- **RF-60** ADMIN habilita/desabilita o acesso de um cliente ao portal.
- **RF-61** CLIENTE informa **apenas o CPF** e vê a lista dos seus contratos com situação (em dia / em atraso / quitado). Página **somente leitura**.
- **RF-62** CLIENTE vê, por contrato: valor emprestado, total a pagar, total pago, saldo, próxima parcela (data e valor), todas as parcelas com status, pagamentos registrados (data, valor, método) e encargos, se houver atraso.
- **RF-63** CLIENTE **não** vê: dados de outros clientes, observações internas, tesouraria, parâmetros, auditoria. Como o acesso é só por CPF, o portal também **não exibe** dados pessoais sensíveis: endereço, telefone, e-mail, chaves PIX, CPF completo (mascarado) e comprovantes.
- **RF-64** Linguagem simples e direta (ex.: "Próxima parcela: R$ 1.149,83 em 15/12/2026").
- **RF-65** CLIENTE gera, no contrato ativo, o Pix copia e cola da próxima parcela ou do total vencido, com encargos, válido no dia (28/11/2026, [ADR-0018](../adr/0018-cobranca-pix-no-portal.md)). Na lista de contratos, cada contrato aberto mostra o próximo valor e permite copiar o Pix dele ali mesmo ([ADR-0020](../adr/0020-chave-pix-de-recebimento-do-sistema.md)).
- **RF-66** CLIENTE avisa que pagou; o aviso vira pagamento pendente de conferência e não altera saldo até o ADMIN confirmar (RF-21).
- **RF-67** ADMIN cadastra a chave Pix de recebimento, única do sistema (tipo, chave, nome do recebedor e cidade), sem relação com pessoa alguma; sem ela, o portal não oferece a cobrança. No portal, o copia e cola é a única exibição da chave (exceção ao RF-63) (29/11/2026, [ADR-0020](../adr/0020-chave-pix-de-recebimento-do-sistema.md)).
- **RF-68** CLIENTE adiciona à própria agenda um evento por parcela não paga com vencimento de hoje em diante; ele confirma na agenda e o evento salvo não acompanha pagamento nem renovação (30/11/2026, [ADR-0019](../adr/0019-lembretes-na-agenda-do-cliente.md)). Não é a cobrança automática (mensagens ativas), que segue fora do MVP.
- **RF-69** O evento da agenda não mostra valor, dado pessoal nem de pagamento (nome, CPF, chave Pix, saldo).
- **RF-80** *(Aprovado em 09/12/2026, RFC-006)* CLIENTE vê, no contrato de juros mensais: parcela fixa, dívida, composição da próxima parcela, quitação prevista e reforços já feitos; e simula "se eu abater X".
- **RF-81** *(Aprovado em 09/12/2026, RFC-006)* CLIENTE gera o Pix copia e cola de um **reforço** com valor escolhido por ele e avisa que pagou; como no RF-66, vira pagamento pendente de conferência (tipo reforço) e só tem efeito depois que o ADMIN confirma.

### Importação
- **RF-70** **[V2: fora do MVP, 24/11/2026]** Importar a planilha histórica: cada linha → Pessoa + Contrato (+ pagamentos consolidados). Linhas inconsistentes entram como PERSONALIZADO numa lista "a revisar".

## 6. Regras de negócio

### Pessoas (RN-P)
- **RN-P01** CPF único e válido. Pode ficar pendente apenas em registros importados.
- **RN-P02** Indicador é uma Pessoa cadastrada; ninguém indica a si mesmo.
- **RN-P03** Cliente **não é entidade separada**: cliente = Pessoa com ao menos um contrato. Indicador, cliente e usuário apontam para a mesma Pessoa.
- **RN-P04** Pessoa com contrato ATIVO não pode ser desativada.

### Contratos (RN-C)
- **RN-C01** Total, valor de parcela, saldo e situação são **sempre calculados** ([RFC-002](../rfc/RFC-002-motor-de-calculo-financeiro.md)); nunca digitados.
- **RN-C02** Juros **simples, sobre o principal, com taxa sempre ao mês**, proporcional ao intervalo das parcelas: `total = principal × (1 + taxa_mensal × n × fator)`, onde `fator` = intervalo em meses, ou intervalo em dias ÷ 30. Em contrato mensal, `fator = 1` (igual à planilha). A tela mostra também a taxa equivalente do período (ex.: 10% a.m. → 2,33% por semana).
- **RN-C03** **Arredondamento para múltiplo de R$ 5, para o mais próximo** (empate sobe), em dois passos:
  1. o total de juros calculado é arredondado (93,33 → 95);
  2. o valor da parcela `(principal + juros) ÷ n` é arredondado (273,75 → 275).
  - Todas as parcelas ficam iguais e redondas; **total do contrato = parcela × n**, e os juros efetivos = total − principal.
  - Vale também para os encargos de atraso (multa + mora) e para os juros do período na modalidade só juros.
  - **Não** se aplica a valores efetivamente pagos nem à tesouraria (dinheiro real é registrado como entrou).
  - O passo (R$ 5) é um parâmetro padrão (RF-40), copiado para o contrato (ADR-0008).
- **RN-C04** Vencimento: na negociação o ADMIN define a **data do 1º vencimento** e a **periodicidade** das parcelas, em **dias** (ex.: a cada 7, 15 ou 30 dias) ou em **meses** (ex.: a cada 1 ou 2 meses).
  - Em meses: mesmo dia do mês; dia inexistente (ex.: 31) → último dia do mês.
  - Em dias: soma exata de dias corridos.
  - A data do 1º vencimento deve ser posterior à data de desembolso.
  - A tela pode usar um componente de calendário para escolher/visualizar as datas (UX em aberto — PEND-06).
- **RN-C05** Contrato só fica ATIVO com desembolso registrado.
- **RN-C06** Contrato ATIVO **não é editado**; mudança = renegociação (novo contrato vinculado). Exceção (09/12/2026, [ADR-0022](../adr/0022-edicao-de-contrato-ativo-sem-pagamento.md)): contrato ATIVO **sem nenhum pagamento** (em qualquer status) nem cobrança Pix, e fora de renovação/renegociação, é editado no próprio contrato: parcelas refeitas, desembolso estornado e lançado de novo no Caixa, antes e depois na auditoria.
- **RN-C07** Renovação (não existe em juros mensais, RN-C27): exige juros do período pagos; contrato atual → RENOVADO; novo contrato com o mesmo principal (ou ajustado) vinculado ao anterior. Sem limite no MVP.
- **RN-C08** Quitação antecipada: valor devido = saldo devedor total (inclui juros contratados das parcelas futuras). O ADMIN pode conceder desconto na quitação conforme RN-D01 a RN-D10 (09/12/2026, [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md); antes: "sem desconto"). Exceção: juros mensais (RN-C26), que não têm juros futuros contratados; o desconto incide sobre o devido de RN-C26.
- **RN-C09** Contrato vai para QUITADO automaticamente quando o saldo devedor chega a zero.
- **RN-C10** Criação bloqueada se o principal exceder o saldo disponível da conta (ou exige confirmação explícita do ADMIN, registrada em auditoria).
- **RN-C11** Na criação, o sistema mostra ao ADMIN os contratos ativos e atrasados da pessoa (aviso, não bloqueio).
- **RN-C12** Parâmetros de encargo são **copiados para o contrato** na criação; alterar o padrão depois não afeta contratos existentes ([ADR-0008](../adr/0008-condicoes-congeladas-no-contrato.md)).

### Encargos de atraso (RN-E)
- **RN-E01** Parcela vencida e não paga após a carência gera: **multa** (% única sobre o valor em aberto da parcela) + **juros de mora** (% ao mês, *pro rata die*, sobre o valor em aberto).
- **RN-E02** Encargos são calculados na data de consulta/pagamento; não são lançados antecipadamente.
- **RN-E03** Valores padrão definidos em formulário (RF-40) e ajustáveis por contrato (RF-41).

### Recebimentos (RN-R)
- **RN-R01** Só pagamento CONFIRMADO produz efeitos (saldo, tesouraria).
- **RN-R02** Distribuição: parcela **mais antiga primeiro**; dentro da parcela: **encargos → juros → principal**.
- **RN-R03** Excedente segue para a próxima parcela; pagamento acima do saldo total é recusado. Em juros mensais o excedente abate o principal (RN-R14).
- **RN-R04** Pagamento parcial permitido (parcela fica PARCIAL).
- **RN-R05** Pagamento antes do vencimento é normal, sem desconto, **exceto** o pagamento que quita o contrato com desconto concedido pelo ADMIN (RN-D01; 09/12/2026, [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md)).
- **RN-R06** (**v1.1**, fora do MVP; [decisoes-2026-11-19](../plano/decisoes-2026-11-19.md) §3) Comprovante obrigatório para PIX, BOLETO e TRANSFERÊNCIA; opcional para ESPÉCIE.
- **RN-R07** Estorno não apaga: marca ESTORNADO e desfaz a distribuição ([ADR-0006](../adr/0006-registros-imutaveis-e-auditoria.md)).
- **RN-R08** Atraso **não é campo do pagamento**: é calculado por parcela.

### Desconto na quitação (RN-D) — aceito pelo Joel em 09/12/2026 ([ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md), [RFC-007](../rfc/RFC-007-desconto-na-quitacao.md))
- **RN-D01** Desconto só na **quitação total**: valor pago + desconto = devido na data do pagamento (principal + juros em aberto, inclusive futuros, + encargos). Pagamento parcial não tem desconto.
- **RN-D02** O desconto abate **juros**, das parcelas mais novas para as mais antigas (juros futuros primeiro), e depois **encargos** (também da mais nova para a mais antiga). **Nunca o principal.**
- **RN-D03** Teto: desconto ≤ juros em aberto + encargos na data. Sem teto em %.
- **RN-D04** Desconto de pelo menos R$ 0,01 e valor pago de pelo menos R$ 0,01: desconto de 100% não existe; perdão total é a baixa como perda (RN-C19).
- **RN-D05** **Motivo obrigatório** (texto curto), auditado com o valor do desconto.
- **RN-D06** Qualquer ADMIN pode conceder; o **portal nunca** concede desconto.
- **RN-D07** O desconto **não é dinheiro**: não entra no caixa nem em "juros recebidos"; o total pago do contrato continua só dinheiro. Aparece no indicador "Descontos concedidos" da tesouraria, no detalhe do contrato e, no portal, como "Desconto na quitação" do contrato quitado.
- **RN-D08** O pagamento com desconto passa pela **conferência** (RN-R01) como os outros. Se, na confirmação, valor pago + desconto não quitar mais o contrato (outro pagamento entrou antes), a confirmação é recusada; o ADMIN rejeita e registra de novo.
- **RN-D09** Estorno do pagamento com desconto desfaz **os dois** (dinheiro e desconto) e reabre o contrato quitado (RN-R10).
- **RN-D10** Sem desconto em contrato RASCUNHO nem BAIXADO_PERDA (recuperação), e não no mesmo pagamento de um reforço (feature "Juros mensais com reforço").

### Tesouraria (RN-T)
- **RN-T01** Saldo da conta = soma das movimentações; nunca digitado.
- **RN-T02** Desembolso e recebimento geram movimentação automaticamente (via eventos).
- **RN-T03** Recebimento é separado em retorno de principal × juros × encargos.
- **RN-T04** MVP opera com **uma conta base**; o modelo já suporta várias.

### Acesso (RN-A)
- **RN-A01** Dois papéis: ADMIN e CLIENTE ([ADR-0007](../adr/0007-controle-de-acesso-por-papeis.md)).
- **RN-A02** CLIENTE só lê, exceto RF-65, RF-66 e RF-81; só acessa dados da Pessoa vinculada ao seu usuário.
- **RN-A03** Toda ação de ADMIN que altera dados é auditada.
- **RN-A04** CLIENTE acessa o portal **somente com o CPF**, sem senha nem outro fator. O acesso é de **leitura** (exceto RF-65/66/81) e só funciona para pessoas com acesso habilitado (RF-60). Proteções invisíveis ao cliente: limite de consultas por IP (10 por minuto, decisão do PM de 24/11), mensagem genérica quando o CPF não existe, registro de cada acesso. *(Risco conhecido: ver legal L-08.)*
- **RN-A05** ADMIN acessa com **login e senha**, sem 2º fator no MVP.

### Juros mensais com reforço (aprovado pelo Joel em 2026-12-09, [RFC-006](../rfc/RFC-006-juros-mensais-com-reforco.md))

Modalidade `INTEREST_ONLY`, na tela **"Juros mensais (com reforço)"**. Caso de referência: principal R$ 10.000,00 a 10% a.m., parcela fixa R$ 1.000,00 (só juros); depois de um reforço de R$ 5.000,00, segue R$ 1.000,00 por mês, agora R$ 500,00 de juros e R$ 500,00 de amortização.

- **RN-C21** Contrato **aberto**: sem número de parcelas nem data final. Grava a **parcela fixa**, maior ou igual aos juros do 1º período; igual aos juros = só juros (não amortiza). Parcela fixa, taxa e base de juros ficam congeladas (ADR-0008).
- **RN-C22** **Base de juros**, escolhida por contrato e congelada: **A, saldo atual** (juros sobre o principal ainda não parcelado, que cai a cada parcela) ou **B, dívida base** (juros sobre o principal em aberto logo depois do último reforço, já descontada a amortização feita até ali; sem reforço, o principal do contrato; entre reforços a base fica fixa e a amortização mensal comum não a reduz; decisão do Joel de 09/12/2026, interpretação aceita por ele). Trocar a base depois de ativo = renegociar. Exemplo, principal R$ 5.000,00, parcela R$ 1.000,00, 10%: A quita em 8 parcelas (500/500, 450/550, 395/605… última R$ 285,00) com R$ 2.285,00 de juros; B quita em 10 parcelas de 500/500 com R$ 5.000,00 de juros.
- **RN-C23** Parcela do período: juros = juros simples da base no período, arredondados ao passo (RN-C03; só os juros); amortização = parcela fixa − juros, limitada ao principal que falta parcelar; a última parcela é menor. Juro não pago não entra na base (sem juro sobre juro): a parcela vence e sofre encargos como qualquer outra (RN-E01).
- **RN-C24** A parcela de cada período é gravada quando o período começa (a 1ª na ativação; as seguintes no vencimento da anterior) e o juro dela fica fixo. O reforço vale a partir da primeira parcela gravada depois da confirmação, **sem pro rata**: a parcela já gravada mantém o juro.
- **RN-C25** **Saldo devedor** = parcelas gravadas em aberto + encargos + principal ainda não parcelado. O contrato fica QUITADO (RN-C09) quando esse saldo zera; pagar só os juros nunca quita.
- **RN-C26** **Quitação antecipada** = principal em aberto + juros da parcela já gravada (período corrente) + encargos, sem juros futuros (exceção ao RN-C08).
- **RN-C27** Renovar não existe nessa modalidade. Renegociar permite escolher a modalidade do novo contrato (inclusive converter parcelado em juros mensais e vice-versa); o novo principal inclui o principal não parcelado (RN-C17). Reforço só existe em juros mensais; mudar parcela fixa, taxa ou base = renegociar.
- **RN-R12** Pagamento tem tipo: **normal** ou **reforço**. Reforço é um pagamento comum (conferência, confirmação, estorno, RN-R01), de qualquer valor maior que zero até o saldo devedor (RN-R03), sem mínimo.
- **RN-R13** Distribuição do reforço na data do pagamento: primeiro as parcelas vencidas ou vencendo no dia (RN-R02, com encargos); o resto **abate o principal ainda não parcelado**; se ainda sobrar, as demais parcelas em aberto.
- **RN-R14** Pagamento normal em juros mensais paga as parcelas vencidas (ou, se não houver, a parcela da vez); o que passar vira **reforço automático**, avisado na prévia (RF-23).
- **RN-R15** Estorno de pagamento que abateu principal não parcelado é **bloqueado** se já foi gravada parcela depois da confirmação dele; correção = ajuste justificado e renegociação (como no RN-R11).
- **RN-R16** A parte do reforço que abate principal entra na tesouraria como retorno de principal (RN-T03).
- **RN-R17** Reforço pelo portal (RF-81): valor livre, de R$ 0,01 até a quitação do dia; o pagamento só é confirmado pelo ADMIN; vale o limite de um aviso pendente por contrato e três por pessoa por dia (ADR-0018, alterada pela [ADR-0023](../adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md)).

## 7. Requisitos não funcionais

- **RNF-01** Cálculos financeiros determinísticos e cobertos por testes com os exemplos da seção 8.
- **RNF-02** Nenhum dado pessoal real no repositório (é público); dados de teste fictícios.
- **RNF-03** Dados pessoais protegidos conforme LGPD ([legal](../legal/pontos-legais.md)).
- **RNF-04** Todo módulo testável isoladamente; integração entre módulos só via contratos públicos/eventos ([RFC-001](../rfc/RFC-001-dominios-e-integracao.md)).
- **RNF-05** Portal do cliente utilizável no celular.
- **RNF-06** Datas no fuso America/Sao_Paulo; valores exibidos em R$ com duas casas.

## 8. Critérios de aceite (exemplos obrigatórios em teste)

| # | Cenário | Esperado |
|---|---|---|
| CA-01 | Principal 5.000,00; 6,33% a.m.; 6 parcelas | juros 1.899,00 → 1.900; parcela 1.150,00; total 6.900,00 (igual à planilha) |
| CA-02 | Principal 2.000,00; 6,25%; 4 parcelas | total 2.500,00; 4 × 625,00 |
| CA-03 | Principal 27.965,50; 7,45%; 10 parcelas | juros 20.834,30 → 20.835; 48.800,50 ÷ 10 = 4.880,05 → parcela 4.880,00; total 48.800,00 |
| CA-04 | Parcela única 5.000,00 a 10%, cliente paga 500,00 e renova | contrato 1 RENOVADO; contrato 2 ATIVO de 5.000,00 vinculado ao 1 |
| CA-05 | Parcela de 1.000,00 em aberto, multa 2%, mora 1% a.m., 15 dias de atraso, carência 0 | multa 20,00 + mora 5,00 = 1.025,00 |
| CA-06 | Pagamento de 1.025,00 na parcela do CA-05 | encargos 25,00 → juros → principal; parcela PAGA |
| CA-07 | Estorno do pagamento do CA-06 | parcela volta a VENCIDA; tesouraria recebe lançamento compensatório |
| CA-08 | 1º vencimento 31/01/2027, a cada 1 mês, 3 parcelas | 31/01/2027, 28/02/2027, 31/03/2027 |
| CA-08b | 1º vencimento 05/01/2027, a cada 7 dias, 4 parcelas | 05/01, 12/01, 19/01, 26/01/2027 |
| CA-08c | 1º vencimento 15/01/2027, a cada 2 meses, 3 parcelas | 15/01, 15/03, 15/05/2027 |
| CA-09 | Consulta pelo CPF do cliente A tenta abrir contrato do cliente B (id na URL) | acesso negado |
| CA-09b | 10 consultas de CPFs diferentes em 1 minuto do mesmo IP | bloqueio temporário do IP |
| CA-11 | 1.000,00 a 10% a.m., semanal, 4 parcelas | fator 7/30; juros 93,33 → 95; 1.095 ÷ 4 = 273,75 → parcela 275,00; total 1.100,00 |
| CA-12 | Arredondamento: 91,00 · 92,50 · 93,33 · 97,49 | 90 · 95 · 95 · 95 |
| CA-10 | Alterar multa padrão depois de criar contrato | contrato existente mantém a multa original |
| CA-13 | (RN-D) Contrato do CA-01 com parcelas 1 e 2 pagas; quitação em 01/02/2027 com desconto de 700,00 | devido 4.600,00; teto 1.266,66; paga 3.900,00; desconto abate juros das parcelas 6, 5 e 4 (316,65 + 316,67 + 66,68); contrato QUITADO; caixa recebe só 3.900,00 ([RFC-007](../rfc/RFC-007-desconto-na-quitacao.md) D-02) |
| CA-14 | *(Aprovado em 09/12/2026)* Juros mensais 10.000,00 a 10%, parcela fixa 1.000,00 | cada parcela 1.000,00 só de juros; pagar todo mês não quita (RN-C25) |
| CA-15 | *(Aprovado em 09/12/2026)* CA-14 com reforço de 5.000,00 em 25/01, vencimentos dia 10 | parcela de 10/02 mantém 1.000,00 de juros; a partir de 10/03, 500,00 de juros + 500,00 de amortização |
| CA-16 | *(Aprovado em 09/12/2026)* 5.000,00, parcela 1.000,00, 10%, base A | 8 parcelas (última 285,00); juros 2.285,00 |
| CA-17 | *(Aprovado em 09/12/2026)* Mesmo caso, base B | 10 parcelas de 1.000,00; juros 5.000,00 |
| CA-18 | *(Aprovado em 09/12/2026)* Reforço com parcela vencida em aberto | a vencida é paga primeiro (com encargos); o resto abate o principal |
| CA-19 | *(Aprovado em 09/12/2026)* Pagamento normal de 1.500,00 com parcela de 1.000,00 | 1.000,00 na parcela; 500,00 de reforço automático, avisado na prévia |
| CA-20 | *(Aprovado em 09/12/2026)* Cotação de quitação, base A, 5.000,00, 1ª parcela paga | 1.000,00 da parcela corrente + 3.950,00 não parcelado = 4.950,00, sem juros futuros |
| CA-21 | *(Aprovado em 09/12/2026)* Estorno de reforço depois de gravada a parcela seguinte | bloqueado (RN-R15) |

## 9. Métricas de sucesso

- ~~100% dos contratos da planilha importados (consistentes ou na lista "a revisar").~~ V2 (24/11/2026): fora do MVP, lançamentos manuais.
- Zero campo financeiro digitado que pudesse ser calculado.
- ADMIN responde "quanto tenho emprestado e quanto está atrasado" em uma tela.
- Cliente consulta a própria situação sem precisar perguntar.

## 10. Decisões de produto registradas

| Data | Pergunta | Decisão |
|---|---|---|
| 2026-11-14 | Encargos de atraso? | Sim, multa + mora, ajustáveis em formulário |
| 2026-11-14 | Desconto em quitação antecipada? | Não no MVP (**alterada em 09/12/2026**, abaixo) |
| 2026-11-14 | Limite de renovações? | Não no MVP |
| 2026-11-14 | "10 e 30"? | São 2 parcelas no mesmo mês; MVP só 1 parcela/mês |
| 2026-11-14 | Perfis de acesso? | ADMIN e CLIENTE (portal de consulta) |
| 2026-11-14 | Score? | Fora do MVP; módulo/feature à parte |
| 2026-11-14 | Login do cliente? | Só CPF, página somente leitura, sem fricção (por ora) |
| 2026-11-14 | Login do ADMIN? | Login e senha, sem 2º fator no MVP |
| 2026-11-14 | Data de vencimento? | 1º vencimento e periodicidade (dias ou meses) negociados no contrato |
| 2026-11-14 | Taxa com periodicidade não mensal (PEND-05)? | Taxa sempre **ao mês**, proporcional ao intervalo |
| 2026-11-14 | Idioma? | Código e termos técnicos em inglês; documentação em pt-BR ([ADR-0012](../adr/0012-idioma-codigo-ingles-docs-portugues.md)) |
| 2026-11-14 | Arredondamento? | Múltiplo de R$ 5, para o mais próximo: juros e depois parcela (RN-C03) |
| 2026-11-14 | Backend? | Node + TypeScript, desde que suporte o futuro módulo de WhatsApp (ver RFC-003 §5) |
| 2026-11-19 | Tela de atualização de pagamento por contrato? | Fica para a v1.1; no MVP, E7-F04 como planejada ([decisoes-2026-11-19](../plano/decisoes-2026-11-19.md)) |
| 2026-11-19 | Upload de comprovante no MVP? | Não. Pagamento registrado sem arquivo; upload, visualização e RN-R06 ficam para a v1.1 ([decisoes-2026-11-19](../plano/decisoes-2026-11-19.md) §3) |
| 2026-12-09 | Desconto em quitação antecipada? | **Sim** (substitui a decisão de 14/11): ADMIN informa o desconto em reais ao registrar o pagamento que quita o contrato, com motivo; abate juros e depois encargos, nunca principal; não entra no caixa (RF-24, RN-D01 a RN-D10; [ADR-0024](../adr/0024-desconto-na-quitacao-antecipada.md)); **aceita pelo Joel em 09/12/2026** |
| 2026-12-09 | Contrato com parcela fixa mensal e reforços? | Sim: modalidade juros mensais (com reforço), RN-C21 a RN-C27 e RN-R12 a RN-R17 (**aceito pelo Joel em 09/12/2026**, [RFC-006](../rfc/RFC-006-juros-mensais-com-reforco.md)) |
| 2026-12-09 | Base dos juros nessa modalidade? | As duas, escolhidas por contrato: saldo atual (A) ou dívida base (B) (RN-C22, **aceito pelo Joel em 09/12/2026**) |
| 2026-12-09 | Reforço pelo portal? | Sim, já nesta entrega: Pix de reforço com valor livre e aviso para conferência (RF-81, RN-R17, **aceito pelo Joel em 09/12/2026**, [ADR-0023](../adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md)) |

## 11. Pendências

- **PEND-01** Quantidade de contas base: assumido **uma** no MVP (RN-T04). Confirmar.
- ~~PEND-02~~ Login do cliente → resolvido: só CPF (RN-A04).
- ~~PEND-03~~ Stack → Node + TypeScript ([RFC-003](../rfc/RFC-003-stack-tecnologica.md)); ADRs aguardam análise do Joel.
- ~~PEND-05~~ Taxa com periodicidade não mensal → resolvido: taxa ao mês, proporcional (RN-C02).
- **PEND-06** UX da escolha de datas (calendário).
- **PEND-04** Carência padrão de encargos (dias) → valor inicial no formulário.

## 12. Fluxos de exceção (aprovado em 2026-11-14)

### Renovação (detalha RN-C07)
- **RN-C13** Os juros do período são pagos com um **pagamento normal** (RF-20), distribuído na parcela como sempre (encargos → juros → principal). A parcela fica PARCIAL, com o principal em aberto.
- **RN-C14** "Renovar" só é permitido quando **juros e encargos vencidos estão pagos**. Juros pagos em parte → renovação bloqueada; o caminho é a renegociação (RN-C17).
- **RN-C15** O novo contrato nasce com principal = **principal em aberto** do anterior, mesmas condições (podem ser ajustadas antes de ativar), 1º vencimento negociado, `contrato_origem_id` preenchido. O anterior vai para RENOVADO.
- **RN-C16** Renovação **não movimenta dinheiro** (nada sai nem entra da conta): não gera desembolso nem recebimento.

### Renegociação
- **RN-C17** Novo principal = **saldo devedor na data** (principal em aberto + juros vencidos não pagos + encargos). A parte que não era principal fica registrada no novo contrato como `valor_capitalizado`, para a tesouraria separar juros de retorno de principal quando for paga.
- **RN-C18** Também não movimenta dinheiro. O anterior vai para RENEGOCIADO.

### Baixa como perda
- **RN-C19** Contrato vai para BAIXADO_PERDA com justificativa obrigatória. O saldo deixa de ser cobrado e de contar como capital emprestado; o valor baixado aparece no indicador **perdas** da tesouraria. Não há movimentação de dinheiro.
- **RN-C20** Pagamento recebido depois da baixa é permitido (**recuperação**): entra na conta como recebimento e no indicador "recuperado"; o contrato continua BAIXADO_PERDA.

### Pagamento em contrato encerrado
- **RN-R09** Contratos QUITADO, RENOVADO, RENEGOCIADO e CANCELADO **não aceitam pagamento**. A mensagem indica o contrato sucessor, quando houver. Exceção: BAIXADO_PERDA (RN-C20).

### Estorno depois de mudança de status
- **RN-R10** Estorno que faz um contrato QUITADO voltar a ter saldo, ou que desfaz o pagamento de encargos (multa/mora), → contrato volta para ATIVO (evento `ContratoReaberto`). *Revisada em 27/12/2026 (decisão do Joel): antes, só principal/juros em aberto reabriam; agora o estorno devolve contrato e parcela ao estado de antes do pagamento, encargos incluídos (cenário A10 passa a reabrir).*
- **RN-R11** Estorno de pagamento de contrato RENOVADO ou RENEGOCIADO é **bloqueado** (o contrato seguinte já depende dele). Correção = ajuste manual justificado no contrato sucessor.

### Operação
- **RNF-07** Backup diário do banco, com retenção mínima de 30 dias, e teste de restauração antes de usar com dados reais.
