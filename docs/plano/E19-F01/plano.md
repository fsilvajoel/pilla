# E19-F01: prova em aparelhos reais

Decisões: [E19.md](../E19.md) (D1, D2, D5)

## Escopo
Com a tela da F04 pronta e contrato de teste, conferir os dois caminhos (`.ics` pela rota e link do Google Agenda). Sem protótipo: a tela já oferece ambos.

Matriz: iPhone (Safari, Chrome) e Android (Chrome, Samsung Internet; com Google Agenda e com Samsung Calendar), cada um também pelo navegador interno do WhatsApp. O Joel executa; o agente prepara o ambiente.

## Critérios de aceite
- **A1** Tabela por combinação: abre a agenda? quantos eventos entram? data certa? alarme entra? duplica ao repetir?
- **A2** Caminho padrão do Android confirmado ou trocado (D5): `.ics` só se todos os eventos entrarem; senão, link do Google Agenda, parcela a parcela.
- **A3** Se a rota com cookie falhar em algum aparelho, vira defeito: gerar o arquivo na página (Blob).
- **A4** Resultado gravado na ADR-0019, sem endereço ou detalhe de infraestrutura.

## Dependências
E19-F02 a E19-F04.
