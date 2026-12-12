# ADR-0004 — Dinheiro em centavos inteiros; taxas em pontos-base

| Campo | Valor |
|---|---|
| Status | Aceito |
| Data | 2026-11-14 |
| Origem | [RFC-002](../rfc/RFC-002-motor-de-calculo-financeiro.md) |

## Contexto
Ponto flutuante gera erros de centavos (0,1 + 0,2 ≠ 0,3). Num sistema financeiro, um centavo errado quebra a conciliação.

## Decisão
- Todo valor monetário é um **inteiro em centavos** (tipo `Dinheiro` do M0), no código e no banco.
- Taxas são **inteiros em pontos-base** (precisão de quatro casas decimais) com periodicidade explícita.
- Arredondamento **meio para cima**, aplicado uma vez por resultado, apenas no M0.
- Divisão em partes coloca o resíduo na última parte.
- Proibido `float`/`double` para dinheiro em qualquer camada (inclusive JSON da API: centavos inteiros ou string decimal).

## Consequências
- Somas sempre fecham.
- Formatação para R$ acontece só na apresentação.

## Esclarecimento de representação (12/12/2026)
No código, banco e API, a taxa é representada como inteiro em pontos-base (`Bps`/`_bps`), não como `number` decimal:
`633` representa 6,33% e equivale à fração decimal `0.0633`. Isso preserva a precisão de quatro casas da decisão sem
usar ponto flutuante.

## Alternativas consideradas
- **Decimal com casas**: válido, mas inteiro é mais simples e portável entre linguagens/banco.
