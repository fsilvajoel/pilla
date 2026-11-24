# Refinamento funcional E10-F06

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra PRD-001 RF-13/RF-14, RFC-004 §3/§6/§7, `docs/plano/E10.md` D8, RN-C13 a RN-C18, o código em `loans.controller.ts` (renew/renegotiate) e `LoansService` e os testes
`loans-renew.http.test.ts` e `loans-renegotiate.http.test.ts`, e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] 409 `LOAN_NOT_ACTIVE` (origem fora de ACTIVE) e 422 `RENEWAL_REQUIRES_INTEREST_PAID`: coerentes com a RFC-004 §6 e a decisão de 24/11.
- [x] Contrato corrigido: `/renew` e `/renegotiate` **não** leem `If-Match` (controller); o plano dizia que exigiam. Coerente com D8 (a origem não muda aqui; a versão é conferida na ativação).
- [x] "Casos de teste" reescrito: C7 é origem SINGLE_PAYMENT/importada; C12 tem extras (renegociação com juros em aberto, importação); C13 é a recusa por status; C14 é 404/400/validação, não "origem inválida".
- [x] A9 precisado (`firstDueDate` obrigatório; chave desconhecida ou valor inválido → 400).
- [ ] A8 mistura 409 com "sem escrita no outbox"; a parte "sem escrita" é coberta por C6/C12. Só anotado.
- [ ] Estado divergente (só apontado): C8 a C14 repetidos entre os dois arquivos (o estado usa sufixo -2/-3); C7, C14 e os extras de C12 fora de `scenarios`.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T11 | ok | ok |
| E10-T12 | ok | ok |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: A9, casos de teste, contrato sem `If-Match` e com 404/400, domínio dos ajustes.

## Pendências de PM
- Confirmar que renovar/renegociar sem `If-Match` (só a ativação confere a versão da origem) é o esperado (padrão sugerido: sim, D8).
