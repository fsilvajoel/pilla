# E13: pendências de PM (refinamento de 24/11)

Perguntas que os docs aprovados não respondem, para o Joel (PM). Cada uma traz a resposta padrão sugerida; o refinamento só a aplica depois do ok. Mesmo formato de `docs/plano/pendencias-pm.md`. As perguntas anteriores da E13 (semana, tetos, carência, rotina diária) já estão resolvidas lá.

Todas as três descrevem o que o código já faz hoje (E13 implementada em `docs/mvp-planning`): confirmar a resposta, ou pedir mudança.

## E13-T10 (E13-F02B)
- id: Q1
- status: aberta
- data: 2026-11-24
- pergunta: o bloco "Pagamentos pendentes de conferência" do painel mostra no máximo 200 itens (`count` e `totalCents` cobrem todos), o que contraria a D7 da E13 ("sem paginação, blocos completos"). Com mais de 200 pendentes, a tela mostra os 200 mais antigos. Isso basta?
- opções: a) manter o teto de 200 sem aviso na tela; b) manter o teto e a tela avisar "Mostrando os 200 mais antigos de N" (muda a F03C); c) sem teto (devolve todos)
- sugestão padrão: b) manter 200 e avisar; é improvável passar de 200 pendentes numa operação pequena, e o aviso evita a lista parecer completa quando não é
- resposta:

## E13-T04 (E13-F02A)
- id: Q2
- status: padrão aplicado, aguarda ok (não bloqueia)
- data: 2026-11-24
- pergunta: em que ordem aparecem as linhas do painel? O PRD (RF-50) não define.
- opções: a) "vencendo hoje" por número do contrato; "vencendo na semana" por vencimento; "atrasadas" da mais atrasada para a menos, e "pendentes de conferência" do mais antigo para o mais novo; b) tudo por pessoa; c) tudo por valor, do maior para o menor
- sugestão padrão: a) é o que o código faz e põe no topo o que pede ação primeiro (a mais atrasada, o pendente que espera há mais tempo)
- resposta:

## E13-T10 (E13-F02B)
- id: Q3
- status: padrão aplicado, aguarda ok (não bloqueia)
- data: 2026-11-24
- pergunta: um pagamento PENDING_REVIEW cujo contrato foi encerrado ou cancelado depois do registro (PAID_OFF, WRITTEN_OFF, CANCELLED) continua aparecendo no painel?
- opções: a) continua, com o status do contrato guardado, até alguém confirmar ou recusar; b) some do painel
- sugestão padrão: a) continua; sumir esconderia dinheiro recebido ainda sem conferência (RF-50 pede mostrar os pendentes). A tela só põe selo para contrato em rascunho
- resposta:
