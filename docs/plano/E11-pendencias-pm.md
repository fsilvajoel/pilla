# E11: pendências de PM

Perguntas que os docs aprovados não respondem, surgidas na revisão do código de 24/11. Nenhuma bloqueia o fluxo principal: a resposta padrão já é o comportamento atual. Formato da fila: `docs/plano/pendencias-pm.md`.

## 1. Quem confere o pagamento (E11-F03)
- status: aberta
- pergunta: o mesmo ADMIN que registrou o pagamento pode confirmá-lo (conferência em dupla fica para depois)?
- opções: a) sim, qualquer ADMIN confirma qualquer pendente; b) não, quem registrou não confirma
- sugestão padrão: a) sim (o MVP tem um único operador; é o que a API faz hoje)
- resposta:

## 2. Estornar fora de ordem (E11-F04)
- status: aberta
- pergunta: pode-se estornar um pagamento confirmado que não é o último do contrato, havendo pagamentos confirmados depois dele?
- opções: a) sim, só o bloqueio de sucessor (RN-R11) vale; b) só o último confirmado do contrato pode ser estornado
- sugestão padrão: a) sim (comportamento atual; as parcelas voltam a aberto e as demais alocações ficam)
- resposta:

## 3. Confirmar vários de uma vez (E11-F05)
- status: aberta
- pergunta: a fila `/pagamentos` precisa de confirmação em lote no MVP?
- opções: a) não, um a um; b) sim, seleção múltipla
- sugestão padrão: a) um a um (o volume do MVP é baixo; lote muda API e transação)
- resposta:
