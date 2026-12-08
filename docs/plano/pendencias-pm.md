# Pendências de PM

Fila única do refinamento funcional (`pm_queue` do `harness.project.yaml`; workflow feature do harness, etapa
1b). O `refiner` abre uma entrada por pergunta de produto que os docs aprovados não respondem; a feature fica
`needs_input` enquanto houver entrada `aberta` dela. O Joel (PM) responde em `resposta`; o refiner aplica na
rodada 2 e marca `resolvida`.

Formato de cada entrada:

```md
## <ID do cartão> (<ID da feature>)
- status: aberta | resolvida
- data: AAAA-MM-DD
- pergunta: <decisão de produto que falta>
- opções: a) ...; b) ...
- sugestão padrão: <opção e por quê>
- resposta: <preenchida pelo PM>
```

## Entradas

## E5-T06 (E5-F02)
- status: resolvida
- data: 2026-11-19
- pergunta: no cadastro de pessoa (caso de uso `createPerson`, fora da E5-F02), qual `code` e HTTP devolver quando o CPF já existe? O catálogo da RFC-004 §6 não tem código para isso. A E5-F02 deixa o erro do banco subir sem tradução (não bloqueia).
- opções: a) 409 com `code` `DUPLICATE_CPF`, detalhe "CPF já cadastrado."; b) 422 com `DUPLICATE_CPF` (como `DUPLICATE_PIX_TRANSACTION`)
- sugestão padrão: a) 409 `DUPLICATE_CPF`, é conflito de recurso e mantém o código estável em inglês (RFC-004 §6)
- resposta: a) 409 `DUPLICATE_CPF`, detalhe "CPF já cadastrado."

## E5-T06 (E5-F02)
- status: resolvida
- data: 2026-11-19
- pergunta: no `createPerson`, o que devolver quando `referredById` aponta para pessoa que não existe (RN-P02: indicador é pessoa cadastrada)? A E5-F02 deixa o erro de FK do banco subir (não bloqueia).
- opções: a) 422 com `code` `REFERRER_NOT_FOUND`, detalhe "Indicador não encontrado."; b) 404 `NOT_FOUND` (código genérico já existente na RFC-004 §6)
- sugestão padrão: a) 422 `REFERRER_NOT_FOUND`, porque o 404 diria que a própria rota não existe
- resposta: b) 404 `NOT_FOUND` genérico

## E5-T06 (E5-F02)
- status: resolvida
- data: 2026-11-19
- pergunta: no cadastro novo, o CPF é obrigatório? RN-P01 diz que só registro importado pode ficar sem CPF, mas o `createPersonRequest` da decisão de 17/11 já lista `cpf` como obrigatório e o repositório aceita nulo (importação). Confirmar que a API de cadastro sempre exige CPF válido.
- opções: a) CPF obrigatório e válido (dígito verificador) no cadastro; nulo só na importação; b) CPF opcional também no cadastro
- sugestão padrão: a) obrigatório, igual a RN-P01 e à decisão de 17/11
- resposta: a) CPF obrigatório e válido (dígito verificador) no cadastro; nulo só na importação

## E5-T11 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: quais campos o `PATCH /people/{id}` edita? RF-01 lista nome, CPF, telefone, e-mail, nascimento e observações; o indicador (`referredById`) não aparece. A E5-F05 implementa só esses seis no `updatePerson` (não bloqueia).
- opções: a) só os seis de RF-01; indicador fica fixo após o cadastro; b) os seis mais `referredById` (com 404 `NOT_FOUND` se não existir e erro de autorreferência)
- sugestão padrão: a) só os seis de RF-01
- resposta: a) só os seis de RF-01
- aplicada como dependência de implementação separada

## E5-T11 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: na edição, enviar `null` limpa um campo opcional? Em especial o CPF: RN-P01 só admite CPF vazio em registro importado. O `updatePerson` aceita o que o banco aceita (não bloqueia).
- opções: a) `null` limpa e-mail, nascimento e observações; CPF não pode ser limpo na edição; b) `null` limpa qualquer campo opcional, CPF incluído; c) `null` não limpa nada (campo ausente e `null` têm o mesmo efeito)
- sugestão padrão: a) limpa os opcionais, menos o CPF (RN-P01)
- resposta: a) limpa os opcionais, menos o CPF (RN-P01)
- aplicada como dependência de implementação separada

## E5-T13 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: qual `code` e HTTP a borda devolve quando a pessoa é indicada por ela mesma (`persons_referred_by_id_check`, RN-P02)? O catálogo da RFC-004 §6 não trata disso. Até a resposta, `personWriteErrorCode` devolve `null` (não bloqueia).
- opções: a) 400 `VALIDATION_FAILED` (o Zod da borda barra antes do banco); b) 422 com código próprio, ex. `SELF_REFERRAL`
- sugestão padrão: a) 400 `VALIDATION_FAILED`, é entrada inválida e o código já existe
- resposta: sem código na API por enquanto; revisar se a edição passar a aceitar `referredById`

## E5-T15 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: como funciona o `search` de `GET /people` (RF-04: nome ou CPF)? Bloqueia E5-T15/E5-T16.
- opções: a) nome por trecho, sem distinguir maiúsculas; CPF por prefixo dos dígitos, ignorando ponto e traço; b) a), e o nome também ignora acentos (exige `unaccent`, extensão nova); c) nome por início da palavra; CPF só exato
- sugestão padrão: a) trecho no nome sem caixa (índice `lower(full_name)` da RFC-005 §3) e prefixo no CPF
- resposta: a) trecho no nome sem caixa (índice `lower(full_name)` da RFC-005 §3) e prefixo no CPF
- aplicada como dependência de implementação separada

## E5-T15 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: qual a ordem da lista de pessoas? O cursor depende dela. Bloqueia E5-T15/E5-T16.
- opções: a) nome (`lower(full_name)`) e, no empate, `id`; b) mais recentes primeiro (`created_at` desc, `id`)
- sugestão padrão: a) por nome com desempate por id
- resposta: a) por nome com desempate por id
- aplicada como dependência de implementação separada

## E5-T15 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: qual o `limit` padrão e o máximo da lista de pessoas, e o que fazer com valor fora da faixa? A RFC-004 §2 mostra `limit=50` só como exemplo. Bloqueia E5-T15/E5-T16.
- opções: a) padrão 50, máximo 100, fora de 1..100 dá 400 `VALIDATION_FAILED`; b) padrão 50, máximo 100, valor acima é reduzido a 100 sem erro
- sugestão padrão: a) 50/100 com 400 fora da faixa; o cursor é opaco (base64 do último nome e id)
- resposta: padrão 20 (decisão do Joel, 19/11, no lugar do 50 sugerido), máximo 100, fora de 1..100 dá 400 `VALIDATION_FAILED`; o cursor é opaco (base64 do último nome e id)
- aplicada como dependência de implementação separada

## E5-T15 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: a lista de pessoas traz as inativas? Bloqueia E5-T15/E5-T16.
- opções: a) traz todas; o `active` do resumo mostra a situação; b) só ativas por padrão, com filtro `?active=` para ver as outras; c) só ativas, sem filtro
- sugestão padrão: b) só ativas por padrão, com filtro opcional
- resposta: b) só ativas por padrão, com filtro opcional
- aplicada como dependência de implementação separada

## E5-T15 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: no `personSummary`, pessoa importada sem CPF (RN-P01) vem com `cpf: null` ou sem o campo? A infra devolve `null` (não bloqueia).
- opções: a) `cpf: null`; b) campo omitido
- sugestão padrão: a) `cpf: null`, forma fixa para o front
- resposta: a) `cpf: null`, forma fixa para o front
- aplicada como dependência de implementação separada

## E5-T15 (E5-F05)
- status: resolvida
- data: 2026-11-19
- pergunta: cursor malformado na listagem (base64 inválido, JSON inválido ou forma errada): erro na infra, tratar como sem cursor ou resolver na borda? Q2 da revisão.
- opções: a) erro na infra; b) tratar como sem cursor; c) borda HTTP
- sugestão padrão: a) erro na infra com cenário novo no T15
- resposta: a) erro na infra com `Error("invalid cursor")`; a borda HTTP traduz para 400 `VALIDATION_FAILED` depois
- aplicada no critério A17 e no cenário C19 (cartões E5-T15 e E5-T16)

## E9-T11 (E9-F06)
- status: resolvida
- data: 2026-11-19
- pergunta: `sonner` (Toaster, já previsto no plano e no T13 done) e `next-themes` (puxado pela CLI no componente `sonner`) não estão em "Dependências permitidas" de `docs/travas.md` §7, e o `check-allowed-deps` recusa. Aprova as duas no runtime web?
- opções: a) aprovar `sonner` e `next-themes`, e o T11 acrescenta as duas à lista da `docs/travas.md` (entra no `allowedPaths`); b) aprovar só `sonner` (Toaster com `theme="light"` fixo, sem `next-themes`, editando o `sonner.tsx` gerado como variante planejada); c) não usar Toaster no MVP (tira `sonner` da lista do T11 e do done do T13)
- sugestão padrão: a) é o caminho padrão da CLI do shadcn, sem editar arquivo gerado; as duas são pequenas e mantidas
- resposta: a) aprovadas `sonner` e `next-themes`; `docs/travas.md` §7 e o T11 atualizados (19/11)

## E9-F06 (ids e link ativo)
- status: resolvida
- data: 2026-11-19
- pergunta: aprova os ids `<id>-error` e `<id>-description` do `FormField` (para `aria-describedby`), e a regra do link ativo do `AdminNav` (`pathname === href` ou prefixo `href + "/"`)? Não vêm de decisão nem de RFC; são proposta do planner, ressalva da revisão.
- opções: a) aprovar como estão; b) outro padrão de ids ou de link ativo (dizer qual)
- sugestão padrão: a) são o padrão usual de acessibilidade e de navegação de seção
- resposta: a) aprovados os ids `<id>-error` e `<id>-description` e a regra do link ativo (19/11)

## E9-T03 (E9-F02)
- status: resolvida
- data: 2026-11-19
- pergunta: P1: qual `code` para o erro 500? A RFC-004 §6 não tem; `problemSchema` só aceita `code` que mapeie o `status`.
- opções: a) `INTERNAL_ERROR`, status 500; b) outro nome (ex. `INTERNAL_SERVER_ERROR`)
- sugestão padrão: a) `INTERNAL_ERROR`, como o D8 fez com `DUPLICATE_CPF`
- resposta: a) `INTERNAL_ERROR` com status 500; RFC-004 §6 editada, `errorCodeSchema` e `errorStatus` no E9-T03 (19/11)

## E9-T02 (E9-F02)
- status: resolvida
- data: 2026-11-19
- pergunta: P2: aprova `reflect-metadata`, `rxjs`, `supertest` e `@types/supertest` em `docs/travas.md` §7?
- opções: a) aprovar as quatro (`supertest` e `@types/supertest` em dev); b) recusar alguma
- sugestão padrão: a) aprovar as quatro
- resposta: a) aprovadas as quatro; `docs/travas.md` §7 atualizada (19/11)

## E9-T05 (E9-F03)
- status: resolvida
- data: 2026-11-19
- pergunta: a busca de pessoas por nome ignora acentos?
- opções: a) sim (exige tratar acentos na consulta); b) não, só caixa
- sugestão padrão: b) só caixa (menor)
- resposta: a) a busca ignora acentos, por ora ("jose" encontra "José"); aplicada nos cartões E9-T04 e E9-T05 (19/11)

## E10-T09 (E10-F05)
- status: resolvida
- data: 2026-11-20
- pergunta: a mora incide sobre o valor original da parcela ou só sobre o saldo que restou depois de um pagamento parcial (RFC-002 §6)?
- opções: a) só sobre o saldo em aberto da parcela; b) sobre o valor original até a quitação da parcela
- sugestão padrão: a) sobre o saldo em aberto
- resposta: a) sobre o saldo em aberto da parcela (aprovado pelo Joel em 20/11)
## E10-T09 (E10-F05)
- status: resolvida
- data: 2026-11-20
- pergunta: durante a carência, a parcela vencida aparece como OVERDUE (status da parcela) ou só depois que a carência acaba? O standing do contrato já usa a carência.
- opções: a) OVERDUE logo após o vencimento, com a carência só isentando os encargos; b) OVERDUE só depois da carência
- sugestão padrão: a) OVERDUE após o vencimento; standing e encargos respeitam a carência
- resposta: a) OVERDUE logo após o vencimento; a carência só isenta encargos (aprovado pelo Joel em 20/11)
## E10-T04 (E10-F02)
- status: resolvida
- data: 2026-11-20
- pergunta: PEND-01: no MVP, existe uma única conta base ("Conta principal") criada pelo seed, ou já há mais contas desde o início?
- opções: a) uma conta base com id fixo no seed; b) várias contas cadastradas pelo ADMIN (exige criar a tela de contas na E12)
- sugestão padrão: a) uma conta base
- resposta: a) uma conta base com id fixo no seed (aprovado pelo Joel em 20/11)
## E11 (esqueleto)
- status: resolvida
- data: 2026-11-20
- pergunta: as decisões de 19/11 §5 citam pagamento em contrato DRAFT, mas DRAFT não tem cronograma. Como alocar?
- opções: a) proibir pagamento em DRAFT (409 `LOAN_NOT_EDITABLE`); b) aceitar e deixar PENDING_REVIEW até a ativação, alocando na confirmação
- sugestão padrão: a) proibir
- resposta: b) aceitar: pagamento em DRAFT fica PENDING_REVIEW até a ativação e aloca na confirmação (Joel em 20/11)
## E12 (esqueleto)
- status: resolvida
- data: 2026-11-21
- pergunta: RN-C10: ao ativar um contrato com valor maior que o caixa da conta, o sistema bloqueia ou pede confirmação? A E10 ativa sem checar (D6), porque o saldo só existe depois da E12.
- opções: a) bloquear com 422; b) avisar e exigir confirmação explícita
- sugestão padrão: b) avisar e pedir confirmação
- resposta: b) avisar, sem bloquear (aprovado pelo Joel em 21/11)

## E12 (esqueleto)
- status: resolvida
- data: 2026-11-20
- pergunta: o painel (RF-32) lê uma tabela materializada `loan_positions` (RFC-005) ou uma consulta pública de lending calculada na hora (ADR-0005)?
- opções: a) consulta pública calculada; b) `loan_positions` atualizada por eventos
- sugestão padrão: a) consulta pública, até haver volume que justifique
- resposta: a) consulta pública calculada na hora (Joel em 20/11)
## E13 (esqueleto)
- status: resolvida
- data: 2026-11-20
- pergunta: haverá uma rotina diária para emitir `InstallmentOverdue` (RFC-004 §7), ou o atraso só é calculado na leitura?
- opções: a) sem rotina no MVP, atraso só na leitura; b) job diário que grava o evento no outbox
- sugestão padrão: a) sem rotina no MVP
- resposta: a) sem rotina no MVP; atraso só na leitura (Joel em 20/11)
## E13 (esqueleto)
- status: resolvida
- data: 2026-11-20
- pergunta: PEND-04: qual o número padrão de dias de carência em `default_terms`?
- opções: a) 0 dias; b) 3 dias; c) outro valor
- sugestão padrão: b) 3 dias
- resposta: a) 0 dias de carência (Joel em 20/11)
## E13-F02A (E13-T03)
- status: resolvida
- data: 2026-11-21
- pergunta: no painel de alertas (RF-50), o que é "vencendo na semana"? O PRD não define a janela.
- opções: a) os próximos 7 dias depois de hoje (hoje + 1 até hoje + 7), sem repetir o que vence hoje; b) o resto da semana civil (até domingo); c) 7 dias incluindo hoje
- sugestão padrão: a) hoje + 1 até hoje + 7: janela fixa, não muda conforme o dia da semana, e "vencendo hoje" fica separado
- resposta: a) hoje + 1 até hoje + 7, sem repetir o que vence hoje; já implementada assim (aprovado pelo Joel em 21/11)

## E13-F01 (E13-T01)
- status: resolvida
- data: 2026-11-21
- pergunta: o RF-40 não fixa limites para os parâmetros padrão. Quais tetos o `PUT /settings/default-terms` deve aceitar (protege de erro de digitação, ex.: multa de 1000%)?
- opções: a) multa, mora e taxa sugerida até 100% (10000 bps), carência até 365 dias, passo de arredondamento até R$ 1.000; b) outros tetos (informar); c) sem tetos
- sugestão padrão: a) tetos de sanidade, fáceis de afrouxar depois (só o schema e os casos C14 a C18 mudam)
- resposta: a) multa, mora e taxa sugerida até 100% (10000 bps), carência até 365 dias, passo de arredondamento até R$ 1.000; já implementada assim (aprovado pelo Joel em 21/11)

## E11-T04 (E11-F02)
- status: resolvida
- data: 2026-11-21
- pergunta: como o ADMIN descarta ou corrige um pagamento PENDING_REVIEW lançado por engano (valor, data ou contrato errados)? O PRD e a RFC-004 só têm registrar, confirmar e estornar; estornar exige CONFIRMED. Um pendente que nunca pode ser confirmado (por exemplo, valor acima do saldo) ficaria para sempre na fila de conferência (RF-50).
- opções: a) sem descarte no MVP: confirmar e depois estornar (gera lançamentos de entrada e de estorno na tesouraria, E12) e, se não puder confirmar, o pendente fica na fila; b) `POST /payments/{id}/reject {reason}` leva o pendente a um status novo REJECTED (mudança na RFC-004 §3 e no check de `payments.status` da RFC-005 §5), sem efeito algum e com auditoria; c) permitir editar o pendente
- sugestão padrão: b) rejeitar com motivo, é o menor desvio e mantém a regra de imutabilidade (ADR-0006); entraria como cartão novo da F04
- resposta: b) `POST /payments/{id}/reject {reason}` leva o pendente a REJECTED, sem efeito financeiro, com auditoria; cartões E11-T16 e E11-T17 na F04, RFC-004 §3 e RFC-005 §5 atualizadas (aprovado pelo Joel em 21/11)

## E11-T04 (E11-F02)
- status: resolvida
- data: 2026-11-21
- pergunta: o catálogo de erros da RFC-004 §6 não tem código para: confirmar pagamento de contrato DRAFT (decisão de 20/11), confirmar ou recusar pagamento que não está PENDING_REVIEW, e estornar pagamento que não está CONFIRMED. Quais códigos e HTTP usar?
- opções: a) 409 `LOAN_NOT_ACTIVE`, 409 `PAYMENT_NOT_PENDING` e 409 `PAYMENT_NOT_CONFIRMED`, acrescentados à RFC-004 §6 pelo cartão E11-T04; b) reaproveitar 422 `LOAN_CLOSED_FOR_PAYMENTS` e 409 `VERSION_CONFLICT`, sem códigos novos
- sugestão padrão: a) três códigos novos, estáveis e específicos (mesmo caminho da pendência de `DUPLICATE_CPF`)
- resposta: a) 409 `LOAN_NOT_ACTIVE`, 409 `PAYMENT_NOT_PENDING` e 409 `PAYMENT_NOT_CONFIRMED`; acrescentados à RFC-004 §6 (aprovado pelo Joel em 21/11)

## E11-T12 (E11-F07)
- status: resolvida
- data: 2026-11-21
- pergunta: como cobrar encargos de uma parcela depois de um pagamento parcial? A RFC-002 §3.5 diz "a multa já paga não é cobrada de novo; a mora corre sobre o novo em aberto a partir da data do pagamento (detalhe a validar nos testes)", mas `@pilla/finance` hoje recalcula multa e mora sobre o em aberto desde o vencimento, o que cobra a multa outra vez após cada parcial.
- opções: a) seguir a RFC-002 §3.5 (multa uma vez; mora corre sobre o novo em aberto desde o pagamento; encargos não pagos continuam devidos), com a feature E11-F07; b) manter o cálculo atual (encargos sempre sobre o em aberto da parcela na data), sem a F07
- sugestão padrão: a) é o que a RFC já diz e é o único que deixa "saldo antes menos pagamento" igual ao "saldo depois"
- resposta: a) seguir a RFC-002 §3.5 (multa uma vez; mora sobre o novo em aberto desde o pagamento), feature E11-F07 mantida (aprovado pelo Joel em 21/11)

## E13-F01: created_by do default_terms (21/11)
- decisão do Joel (21/11): enquanto não há login, `created_by` da nova vigência herda o da linha vigente; vira o ator real quando a épica de Acesso/login existir.

## E12-T01 (E12-F01)
- status: resolvida
- data: 2026-11-21
- pergunta: a ativação de contrato importado (`originType` IMPORT) deve lançar DISBURSEMENT no caixa? O dinheiro saiu antes do sistema existir.
- opções: a) sim, lança DISBURSEMENT como qualquer ativação (o aporte inicial cobre o histórico); b) não lança; o caixa importado entra por um ajuste de abertura
- sugestão padrão: a) lança DISBURSEMENT (RENEWAL e RENEGOTIATION não lançam)
- resposta: a) a sugestão padrão (aprovada pelo Joel em 21/11)

## E12-T03 (E12-F02)
- status: resolvida
- data: 2026-11-21
- pergunta: retirada (ou ajuste negativo) maior que o saldo da conta deve ser aceita, deixando o caixa negativo?
- opções: a) aceitar (o caixa registrado pode divergir do real; RN-C10 também só avisa); b) recusar com 422 `INSUFFICIENT_CASH`
- sugestão padrão: a) aceitar
- resposta: a) a sugestão padrão (aprovada pelo Joel em 21/11)

## E12-T07 (E12-F04)
- status: resolvida
- data: 2026-11-21
- pergunta: definições do painel (RF-32): (1) "previsão" = principal + juros em aberto das parcelas de contratos ACTIVE com vencimento no mês, sem encargos?; (2) período = mês corrente em Brasília, com caixa, emprestado e perdas sendo posição de agora?; (3) "perdas" = principal em aberto dos contratos WRITTEN_OFF?; (4) "juros recebidos" separa encargos de mora em outro indicador?; (5) % comprometido = emprestado / (caixa + emprestado), com `max_committed_bps` só exibido, sem bloquear?
- opções: a) as cinco definições acima; b) outras definições, a informar por item
- sugestão padrão: a) as cinco definições acima
- resposta: a) a sugestão padrão (aprovada pelo Joel em 21/11)

## E12-T09 (E12-F05)
- status: resolvida
- data: 2026-11-21
- pergunta: o painel fica no topo de `/caixa` (uma tela só) e o aviso RN-C10 no diálogo "Ativar" usa o texto "O caixa registrado (R$ X) é menor que o valor do contrato (R$ Y). Você pode ativar mesmo assim.", sem bloquear?
- opções: a) sim, uma tela e esse texto, sem bloqueio; b) painel em rota própria e/ou outro texto
- sugestão padrão: a)
- resposta: a) a sugestão padrão (aprovada pelo Joel em 21/11)

## E14-T03 (E14-F02)
- status: resolvida
- data: 2026-11-23
- pergunta: quanto tempo dura a sessão do admin e quantas tentativas de login erradas são aceitas antes de bloquear?
- opções: a) sessão cai após 2 h sem uso e no máximo 12 h depois do login; 5 tentativas por minuto por IP, depois espera um minuto; b) outros prazos e limites, a informar
- sugestão padrão: a)
- resposta: a) sessão cai após 2 h sem uso e dura no máximo 12 h; 5 tentativas por minuto por IP, depois espera de 1 minuto (Joel, 24/11)

## E14-T09 (E14-F05)
- status: resolvida
- data: 2026-11-23
- pergunta: qual a regra de senha do admin, e criar admin ou recuperar senha esquecida pode ser só pelo comando no servidor (sem tela e sem e-mail) no MVP?
- opções: a) senha de 12 a 200 caracteres, sem exigir número ou símbolo; criação e recuperação só pelo comando `db:seed-admin`; b) outra regra e/ou tela de troca de senha no MVP
- sugestão padrão: a)
- resposta: a) senha de 12 a 200 caracteres sem exigir número ou símbolo; criar/recuperar admin só pelo comando `db:seed-admin` (Joel, 24/11)

## E14 (esqueleto)
- status: resolvida
- data: 2026-11-23
- pergunta: o RF-60 (acesso do cliente ao portal) fica fora da E14 e entra junto com a entrega do portal?
- opções: a) fora da E14, entra com o portal; b) entra na E14
- sugestão padrão: a)
- resposta: a) RF-60 fora da E14, entra com o portal (Joel, 24/11)

## E15-T03 (E15-F02)
- status: resolvida
- data: 2026-11-23
- pergunta: valores do acesso do portal (RN-A04, CA-09b). O PRD fixa só "30 consultas de CPFs diferentes em 1 minuto do mesmo IP = bloqueio temporário". Faltam: quanto dura o bloqueio, quanto dura a sessão do cliente, e como o servidor enxerga o IP.
- opções: a) 30 tentativas por IP em janela de 60 s; o bloqueio dura até a janela esvaziar (no máximo 60 s); sessão com 30 min de inatividade e teto de 2 h; IP lido de `request.ip` (atrás de proxy o deploy precisa de `trust proxy`, decisão de infra); b) outros valores, a informar por item
- sugestão padrão: a)
- resposta: a) com corte a 1/3 (Joel achou as janelas amplas demais para um sistema pequeno): 10 tentativas por IP em janela de 60 s (era 30); bloqueio até a janela esvaziar, no máximo 60 s (mantido); sessão do cliente com 10 min de inatividade (era 30) e teto de 40 min (era 2 h); IP de `request.ip`, atrás de proxy o deploy precisa de `trust proxy` (decisão de infra, registrada). (24/11) Atualização do deploy (Joel): o IP vem de `CF-Connecting-IP`, com opt-in `PILLA_TRUST_CF_CONNECTING_IP` e a aplicação alcançável só pelo Cloudflare Tunnel (`docs/dev/deploy.md`); `trust proxy` não é usado.

## E15-T03 (E15-F02)
- status: resolvida
- data: 2026-11-23
- pergunta: o `access_logs.cpf_hash` (RFC-005 §7: hash do CPF digitado) precisa de uma chave secreta nova, `PILLA_ACCESS_HASH_KEY` (HMAC-SHA256), porque hash simples de CPF (11 dígitos) se quebra por força bruta. Pode entrar variável de ambiente nova (obrigatória, só no `.env`, nunca no git)?
- opções: a) sim, HMAC com chave nova obrigatória; b) hash SHA-256 simples, sem variável nova (mais fraco, o log deixa de proteger o CPF)
- sugestão padrão: a)
- resposta: b) SHA-256 simples do CPF em `access_logs.cpf_hash`, sem variável de ambiente nova; o Joel aceitou o risco menor de proteção do CPF no log. `PILLA_ACCESS_HASH_KEY` deixa de existir. (24/11)

## E15-T05 (E15-F03)
- status: resolvida
- data: 2026-11-23
- pergunta: RF-60 (ADMIN habilita/desabilita acesso): (1) pessoa sem CPF (importada, ficha aceita CPF vazio) pode ser habilitada? (2) a tela precisa ler o estado atual do acesso, mas a RFC-004 §3 só tem o `PUT`; pode entrar um `GET /portal-access/{personId}` de leitura?
- opções: a) (1) não: 422 com código novo `PERSON_WITHOUT_CPF` (entra na RFC-004 §6) e a tela explica "Cadastre o CPF para liberar o acesso."; (2) sim, `GET /portal-access/{personId}`; b) (1) permitir habilitar sem CPF (não adianta, o cliente entra por CPF); (2) estado vem dentro da ficha da pessoa, sem endpoint novo
- sugestão padrão: a)
- resposta: a) pessoa sem CPF não habilita (422 `PERSON_WITHOUT_CPF`; tela "Cadastre o CPF para liberar o acesso."); `GET /portal-access/{personId}` existe (24/11)

## E15-T07 (E15-F04)
- status: resolvida
- data: 2026-11-23
- pergunta: o que o cliente vê no portal (RF-61, RF-62): (1) quais contratos entram na lista; (2) quais pagamentos entram em "pagamentos registrados"; (3) qual é o valor de "próxima parcela".
- opções: a) (1) só contratos ACTIVE e PAID_OFF; renovado, renegociado, baixado, rascunho e cancelado não aparecem; (2) só pagamentos CONFIRMED e não estornados (pendente, rejeitado e estornado não aparecem); (3) total da parcela menos o já pago, sem encargos, que saem separados como "encargos de atraso"; b) mostrar também contratos renovados/renegociados/baixados como "Encerrado", e/ou pagamentos pendentes como "em conferência"
- sugestão padrão: a) é o mínimo que o PRD pede e não expõe estado interno (baixa) nem pagamento ainda não conferido
- resposta: a) contratos só ACTIVE e PAID_OFF; pagamentos só CONFIRMED não estornados; próxima parcela = total da parcela menos o já pago, encargos de atraso separados (24/11)

## E15-T09 (E15-F05A)
- status: resolvida
- data: 2026-11-23
- pergunta: textos da tela de entrada do portal (RF-64) e o que mostrar quando o CPF é recusado. RN-A04 manda mensagem genérica; qual texto e há "fale com quem fez o seu empréstimo"?
- opções: a) usar a tabela de textos de `docs/plano/E15-F05A/plano.md` ("Não foi possível entrar com este CPF. Se você acha que deveria ter acesso, fale com quem fez o seu empréstimo."; sem mostrar nome nem iniciais do cliente depois de entrar); b) outros textos, a informar
- sugestão padrão: a)
- resposta: a) textos de `docs/plano/E15-F05A/plano.md` (24/11)

## E16-T03 (E16-F02)
- status: resolvida
- data: 2026-11-23
- pergunta: não há amostra da planilha no repositório (nem exemplo, nem estrutura). Quais são as colunas do CSV e como cada uma vira campo? Linha sem nome, sem valor emprestado ou sem data de contrato utilizável deve ser rejeitada (fora da lista "a revisar", só no relatório) ou virar contrato mesmo assim?
- opções: a) usar o conjunto sugerido em `E16.md` D3 (`nome, cpf, data_contrato, valor_emprestado, taxa_mensal, parcelas, primeiro_vencimento, periodicidade, tipo, valor_parcela, total_pago, data_ultimo_pagamento, observacao`) e rejeitar só o que não tem nome, valor ou data; b) o Joel informa as colunas reais (ideal: planilha anonimizada, nunca a real) e rejeição só sem nome ou valor
- sugestão padrão: a) colunas sugeridas e rejeição só sem nome, valor ou data de contrato (a troca de nomes mexe só em `column-map.ts`); pedir ao Joel uma planilha anonimizada antes da implementação do E16-T04
- resposta: adiado para V2 (24/11, fora do MVP): importação de planilha saiu do MVP; lançamentos manuais no primeiro momento

## E16-T04 (E16-F04)
- status: resolvida
- data: 2026-11-23
- pergunta: como evitar duplicidade? (1) pessoa sem CPF com mesmo nome de pessoa já cadastrada antes da importação; (2) arquivo reenviado com pequenas alterações
- opções: a) nunca casar por nome com pessoa existente (só dentro do mesmo arquivo, marcando "a revisar"); reenvio do mesmo arquivo recusado por hash, arquivo alterado cria de novo, com aviso na tela; b) casar por nome exato com pessoa existente e marcar "a revisar"
- sugestão padrão: a) mais seguro: não funde duas pessoas diferentes por engano; o Joel funde manualmente na revisão
- resposta: adiado para V2 (24/11, fora do MVP): importação de planilha saiu do MVP; lançamentos manuais no primeiro momento

## E16-T05 (E16-F03)
- status: resolvida
- data: 2026-11-23
- pergunta: o número do contrato importado segue a sequência anual (`AAAA-NNNN`) do ano de `data_contrato`, ou a planilha tem numeração própria a preservar?
- opções: a) sequência anual do ano do contrato (consome a numeração desse ano); b) guardar o número da planilha em observação interna e usar a sequência do ano corrente
- sugestão padrão: a) sequência anual do ano de `data_contrato`, único e já validado pelo CHECK de `loans.loan_number`
- resposta: adiado para V2 (24/11, fora do MVP): importação de planilha saiu do MVP; lançamentos manuais no primeiro momento

## E16-T06 (E16-F03)
- status: resolvida
- data: 2026-11-23
- pergunta: o pagamento consolidado importado precisa de um `method`; o schema aceita PIX, BOLETO, CASH, BANK_TRANSFER. Qual usar? E a data do pagamento ausente?
- opções: a) `CASH` e, sem `data_ultimo_pagamento`, a data de hoje com motivo `PAID_DATE_MISSING`; b) incluir um método `IMPORTED` (mudança de schema e de constraint em payments)
- sugestão padrão: a) `CASH` (sem mudar schema de pagamentos); a origem importada fica rastreável pelo lote em `imports.import_rows`
- resposta: adiado para V2 (24/11, fora do MVP): importação de planilha saiu do MVP; lançamentos manuais no primeiro momento

## E16-T07 (E16-F02)
- status: resolvida
- data: 2026-11-23
- pergunta: qual a tolerância para considerar o cronograma da planilha igual ao calculado pelo sistema (arredondamento de parcela)? Fora dela a linha vira PERSONALIZADO em "a revisar".
- opções: a) 0 centavo (bate ao centavo); b) até 1 centavo por parcela; c) outro valor
- sugestão padrão: a) 0 centavo; é uma constante única em `classify-row.ts`, ajustável depois de ver o primeiro relatório real
- resposta: adiado para V2 (24/11, fora do MVP): importação de planilha saiu do MVP; lançamentos manuais no primeiro momento
