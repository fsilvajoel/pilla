# E18-F05: Conferência no admin

## Escopo
Lista e detalhe de pagamentos mostram a origem "Portal" e o `txid`; confirmar e rejeitar seguem as rotas atuais.

## Critérios de aceite
- A1. `GET /payments` devolve `channel` e `txid` (nulo fora do portal). A2. Aviso do portal confirma com um toque.
- A3. Pagamento com `created_by` nulo aparece em todas as telas sem erro.

## Dependências
F02.
