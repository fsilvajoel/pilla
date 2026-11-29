# E18-F04: Tela do portal

Decisões: [E18.md](../E18.md) (D1, D2, D6, D8).

## Escopo
No detalhe do contrato: bloco "Pagar com Pix" (opções com valor, gerar, copiar, "Já paguei") e estado "pagamento em
conferência". Sem opção, o bloco não aparece. Textos em `portal-texts.ts`; erros em linguagem simples.

## Critérios de aceite
- A1. Um toque copia o código; avisa que copiou. A2. Informa que vale até hoje e que o saldo muda após a conferência.
- A3. Em 390 px sem rolagem horizontal; foco e leitor de tela ok. Sem teste de tela nesta fase.

## Dependências
F01 (contrato); integra com F03.
