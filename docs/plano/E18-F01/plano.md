# E18-F01: BR Code e contratos

Decisões: [E18.md](../E18.md) (D1, D4, D5).

## Escopo
- `apps/api/src/payments/domain/br-code.ts` (puro: TLV, CRC16, texto ASCII) e `txid.ts`.
- Porta `apps/api/src/payments/domain/pix-provider.ts` (`PixProvider`) com a implementação estática.
- Zod em `packages/schemas/src/api/payments/portal-pix.ts`: opção, consulta, cobrança e aviso. Códigos novos no
  catálogo de problemas e nas mensagens pt-BR.

## Critérios de aceite
- A1. CRC confere com vetor conhecido (`123456789` → `29B1`) e com exemplo completo do Manual do BR Code.
- A2. Valor com ponto e dois decimais, calculado de centavos sem ponto flutuante.
- A3. Nome com acento ou longo sai em ASCII com até 25; vazio vira texto padrão. Cidade com até 15.
- A4. `txid` só `[A-Z0-9]`, 14 caracteres; chave ou valor inválido (zero, negativo) é erro.

## Dependências
Nenhuma.
