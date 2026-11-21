# PORTAL-F01 — Portal do cliente (PRD)

Status: Proposto (aguarda aprovação do Joel por hash; ver `sdd.py approve`).
Origem: PRD-001 (RF-61, RF-62, RF-63, RF-64; RN-A04; CA-09, CA-09b), RFC-004 §4–§5, ADR-0007, ADR-0011.
Fora do escopo: RF-60 (o ADMIN liga/desliga o acesso; a tabela `portal_access` já existe e é só lida aqui).

## Problema

O cliente não tem como consultar sozinho a situação dos próprios contratos. Hoje só o ADMIN vê parcelas, pagamentos e saldo,
e o cliente precisa perguntar por fora. O PRD-001 prevê um portal só de leitura, com entrada por CPF, para pessoas com acesso
habilitado. O risco L-08 (um cliente ver dado de outro) é o principal risco desta entrega.

## Requisitos funcionais

- **RF-61 (entrada e lista).** O cliente informa só o CPF. Se o CPF pertence a uma pessoa com `portal_access.enabled = true`,
  o sistema abre uma sessão CLIENT e mostra a lista dos contratos dela, cada um com a situação: em dia, atrasado ou quitado.
  O portal não oferece nenhuma ação de escrita.
- **RF-62 (detalhe do contrato).** Para cada contrato da pessoa da sessão: valor emprestado, total do contrato, total pago,
  saldo devedor, próxima parcela (número, vencimento, valor), todas as parcelas com o status de cada uma, os pagamentos
  confirmados (data, valor, forma) e os encargos de atraso por parcela.
- **RF-63 (o que nunca aparece).** A resposta do portal não contém: dados de outras pessoas, observações internas, tesouraria,
  parâmetros, auditoria, endereço, telefone, e-mail, chaves PIX, comprovantes e o CPF completo (só mascarado).
- **RF-64 (linguagem).** Textos em linguagem simples, com valores em reais e datas no formato brasileiro, por exemplo
  "Próxima parcela: R$ 1.149,83 em 15/12/2026".
- **RN-A04.** Entrada só por CPF, só leitura, só para pessoa habilitada; limite de tentativas por IP; mensagem genérica
  quando a entrada falha; toda tentativa gravada em `access_logs` com o resultado (OK, NOT_FOUND, DISABLED, RATE_LIMITED).

## Requisitos não funcionais

- **Isolamento (ADR-0007).** Consultas e DTO próprios do portal, sempre filtrados pelo `personId` da sessão. Nenhuma rota do
  portal recebe `personId` do cliente nem importa DTO do ADMIN (trava em `docs/regras/travas.md`).
- **Sessão (ADR-0011).** Cookie `httpOnly`, `Secure`, `SameSite=Lax`; o banco guarda só o SHA-256 do token
  (`sessions.id`); papel `CLIENT`.
- **Dados de teste (RNF-02).** Testes e seeds sem dado real de pessoa.
- **Privacidade do log.** `access_logs` guarda o hash do CPF (`cpfHash`), nunca o CPF em claro.
- **Medida verificável de exposição.** O DTO do portal tem lista fechada de campos; teste falha se surgir campo fora dela.

## Critérios de aceite

- **CA-09.** Cliente A, com sessão válida, pede `GET /portal/loans/{id}` de um contrato da pessoa B e recebe 404
  `NOT_FOUND`, com o mesmo corpo de um id inexistente.
- **CA-09b.** 30 CPFs diferentes em 1 minuto a partir do mesmo IP: a 31ª tentativa recebe 429 `TOO_MANY_REQUESTS` e
  `access_logs` registra `RATE_LIMITED` para esse IP.
- **CA-P1 (RF-61).** CPF de pessoa habilitada abre sessão (cookie emitido) e `GET /portal/loans` lista só os contratos dela,
  cada um com `standing` em {`CURRENT`, `OVERDUE`, `PAID_OFF`} (em dia, atrasado, quitado).
- **CA-P2 (RF-61, RN-A04).** CPF inexistente e CPF de pessoa desabilitada recebem a mesma resposta (status e corpo) e
  geram `NOT_FOUND` e `DISABLED` no log, respectivamente.
- **CA-P3 (RF-62).** O detalhe traz os campos do exemplo da RFC-004 §5, com valores conferidos contra `assessLoan`.
- **CA-P4 (RF-63).** O JSON de lista e de detalhe não contém nenhuma chave fora da lista fechada do DTO do portal.
- **CA-P5 (RF-64).** Na tela `/portal`, a próxima parcela aparece no formato "Próxima parcela: R$ X em DD/MM/AAAA".
- **CA-P6.** Sem sessão, `GET /portal/loans` responde 401 `UNAUTHENTICATED`; `DELETE /portal/session` invalida o cookie.

## Decisões (21/11, padrões conservadores a pedido do Joel; revisáveis antes da aprovação)

1. **Sessão.** Expira após 30 minutos sem uso (`lastSeenAt`) e no máximo 2 horas após a entrada (`expiresAt`), o que vencer
   primeiro.
2. **Máscara do CPF.** Formato `***.456.789-**` (mostra só os dígitos 4 a 9). Aparece só no cabeçalho da tela `/portal`; a
   API devolve o campo `cpfMasked` já mascarado e nunca o CPF completo.
3. **Limite por IP.** Conta toda tentativa que termina em `NOT_FOUND` ou `DISABLED` (entrada com sucesso não conta). Acima de
   30 em 1 minuto o IP fica bloqueado por 15 minutos (429 `TOO_MANY_REQUESTS`, resultado `RATE_LIMITED`).
4. **Enumeração.** Além do IP, limite por `cpfHash`: 10 tentativas com falha em 15 minutos, de qualquer IP, geram 429. A
   resposta de CPF inexistente, desabilitado e válido demora no mínimo 250 ms (piso fixo), para o tempo não vazar existência.
5. **Contratos exibidos.** O portal lista só contratos `ACTIVE` (`CURRENT` ou `OVERDUE`) e `PAID_OFF` (`PAID_OFF`).
   `RENEWED`, `RENEGOTIATED`, `WRITTEN_OFF`, `CANCELLED` e `DRAFT` não aparecem na lista e o detalhe deles responde 404
   igual a contrato inexistente (contrato renovado ou renegociado é substituído por um novo, que aparece).

Perguntas em aberto: nenhuma.
