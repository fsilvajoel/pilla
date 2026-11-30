# E19-F04: bloco "Lembretes" na tela do contrato

Decisões: [E19.md](../E19.md) (D1, D3, D5, D7)

## Escopo
`apps/web/components/portal/portal-reminders.tsx`, em `contratos/[id]/page.tsx`, entre Pix e Parcelas. Botão "Adicionar à minha agenda" abre o caminho da plataforma (D5). Detecção de plataforma em função pura, em `apps/web/lib`.

## Critérios de aceite
- **A1** Um toque abre a agenda (ou o arquivo) no caminho da plataforma (D5); link "Usar outra agenda" oferece a alternativa.
- **A2** Texto simples (RF-64): o cliente precisa confirmar na agenda, e o lembrete não muda se ele pagar ou renovar. Sem "ativado" (D1).
- **A3** Orientação curta para quem abriu pelo WhatsApp: abrir no navegador se nada acontecer.
- **A4** Some com contrato `PAID_OFF` ou sem parcela futura.
- **A5** 390 px, botão `h-12 w-full text-base`, acessível por teclado e leitor de tela.
- **A6** Teste só na detecção (iPhone, iPad que se apresenta como Mac, Android, outro); tela sem teste.

## Dependências
Assinaturas da E19-F02; rota da E19-F03.
