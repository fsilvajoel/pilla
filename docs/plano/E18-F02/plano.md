# E18-F02: Banco e consultas públicas

Decisões: [E18.md](../E18.md) (D4, D6, D7).

## Escopo
- `payments.pix_charges`: `id`, `loan_id`, `person_id`, `account_id`, `option`, `amount_cents > 0`, `txid` único,
  `charge_date`, `br_code`, `payment_id` nulo único (FK), `created_at`. Única por (`loan_id`, `option`, `amount_cents`,
  `charge_date`, `account_id`) enquanto `payment_id` é nulo (índice parcial).
- `payments`: `channel` aceita `PORTAL`; `created_by` nulo só em `PORTAL` (CHECK); índice único parcial em `loan_id`
  onde `PENDING_REVIEW` e `PORTAL`. Migração `payments/0002`.
- `treasury/public`: chave vinculada e situação da conta. `people/public`: chave Pix com nome e cidade do dono.
- Repositório `payments/infra/pix-charge-repository.ts` (buscar do dia, inserir, ligar ao pagamento).

## Critérios de aceite
- A1. CHECKs e índices testados com inserções aceitas e recusadas. A2. Pagamentos existentes continuam válidos.
- A3. Consulta de chave sem endereço devolve cidade nula. A4. Inserção concorrente da mesma cobrança devolve uma só.

## Dependências
Nenhuma.
