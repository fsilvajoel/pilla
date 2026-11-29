# E18-F03: Endpoints do portal

Decisões: [E18.md](../E18.md) (D1 a D8).

## Escopo
Controller e serviço em `payments` (`http/portal-pix.controller.ts`, `application/portal-pix-service.ts`), com
`PortalSessionGuard`, valor calculado no servidor e auditoria `CLIENT`.

## Critérios de aceite
- A1. Sem sessão: 401. Contrato ou cobrança de outra pessoa: 404 igual a inexistente.
- A2. Mesma escolha no dia devolve a mesma cobrança enquanto sem aviso; valor diferente, ou cobrança já avisada, gera
  outra. Com aviso pendente no contrato, gerar cobrança é 409. Dado que não cabe no BR Code: 422, nunca 500.
- A3. Valor vence com encargos iguais aos da prévia; confirmar o pagamento quita exatamente as parcelas escolhidas.
- A4. Aviso: cria `PENDING_REVIEW`, não muda saldo; repetido é idempotente; repetido após conferência 409; segundo
  pendente 409; expirada 409; quarto
  no dia 429. A5. Sem chave, conta inativa ou contrato não `ACTIVE`: 422 e opções vazias. A6. Auditoria gravada.

## Dependências
F01, F02.
