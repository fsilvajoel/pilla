# E17-F05: Gráfico de recebimentos e saúde da carteira na tela

Plano geral e decisões: [E17.md](../E17.md) (D6). Modelo: [`docs/estudo/painel-admin/`](../../estudo/painel-admin/).

## Escopo
- Funções `getDashboardForecast(days)` e `getDashboardPortfolio()` em `apps/web/lib/api/dashboard.ts` (com teste
  da função de cliente, como `dashboard.test.ts`, por ser lógica).
- Gráfico de barras 14 dias (recebido x previsto) com o componente de chart do shadcn (Recharts), cores pelos
  tokens; tooltip com valor do dia; aba "14 dias" ativa, "Mês" e "6 meses" fora do MVP (escondidas).
- Bloco "Saúde da carteira": barra segmentada Em dia/Parcial/Em atraso com quantidade e valor; inadimplência em %;
  atraso médio; quitados no mês; "Terminam em 30 dias" com link para a lista de empréstimos filtrada.

## Critérios de aceite
- A1. Barras de hoje em diante mostram só previsto; dias passados não existem (a janela começa hoje).
- A2. Clicar numa barra abre `/alertas` filtrado pelo dia.
- A3. `delinquencyBps` vira % com 1 casa (ex.: 1234 → 12,3%).
- A4. Carteira vazia mostra estado vazio, não barra quebrada.
- A5. Celular: gráfico ocupa a largura sem rolagem horizontal.

## Dependências
E17-F01, E17-F02, E17-F04.

## Estado do código
Nenhum. Conferir se `components/ui/chart.tsx` do shadcn já está instalado; se não, instalar pelo CLI do shadcn.
