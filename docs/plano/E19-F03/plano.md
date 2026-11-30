# E19-F03: rota do portal que entrega o `.ics`

Decisões: [E19.md](../E19.md) (D3, D6)

## Escopo
`GET /portal/contratos/[id]/lembretes.ics` em `apps/web/app/(portal)/portal/contratos/[id]/lembretes.ics/route.ts`: lê a sessão, chama `getPortalLoan` e devolve o texto da F02. Fica sob `/portal` para receber o cookie. Modelo: `sessao-vencida/route.ts`.

## Critérios de aceite
- **A1** 200 com `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: inline`, nome de arquivo sem dado pessoal, `Cache-Control: no-store`.
- **A2** Sem sessão ou 401 da API: redireciona (Location relativo) para a sessão vencida.
- **A3** Contrato de outra pessoa, inexistente ou id inválido: mesmo 404. Quitado ou sem parcela futura: 404.
- **A4** Falha da API: erro, nunca um `.ics` vazio.
- **A5** Testes em `route.test.ts` para A1 a A4; a rota só lê.

## Dependências
Assinaturas da E19-F02.
