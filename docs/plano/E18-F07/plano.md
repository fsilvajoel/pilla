# E18-F07: chave Pix de recebimento única e oferta na lista do portal

Feature que substitui E18-F06 conforme ADR-0020. O identificador F07 já constava em `E18.md`, mas o plano por feature
estava ausente.

## Escopo

- Configuração única do recebedor em `GET/PUT /api/v1/settings/pix-key`, protegida por sessão ADMIN, com versão
  `If-Match`, auditoria e formulário em Configurações.
- O serviço de cobrança usa a chave, o nome e a cidade configurados para gerar o BR Code; a chave não sai em resposta
  do portal fora do próprio código Pix.
- A lista de contratos do portal oferece Pix quando o contrato e a chave atendem às regras de disponibilidade; cliente
  pode copiar o código/gerar cobrança e abrir o detalhe para as opções restantes.
- A relação antiga entre conta e chave de pessoa não é migrada. Sem chave do recebedor configurada, não há oferta Pix.

## Critérios de aceite

- A1. ADMIN lê e salva a chave única; validação, versão concorrente e auditoria são cobertas pela API e pelos schemas.
- A2. Configuração ausente ou contrato sem cobrança disponível não oferece Pix; contrato elegível mostra a opção e o
  valor calculado pelo servidor.
- A3. A chave não aparece em JSON, HTML ou texto da aplicação fora do BR Code; tentativas do portal continuam
  limitadas à própria pessoa e ao contrato elegível.
- A4. O código gerado contém recebedor e valor corretos e é aceito por um aplicativo bancário com valor pequeno.
  Este último critério exige teste manual real e não é comprovado pela suíte automatizada.

## Evidência e estado (12/12/2026)

Implementação e testes automatizados encontrados:

- API de configuração: `apps/api/src/payments/http/pix-receiver.controller.ts`,
  `apps/api/src/payments/http/pix-receiver.http.test.ts`,
  `apps/api/src/payments/application/pix-receiver-service.test.ts` e
  `apps/api/src/payments/infra/pix-receiver-repository.test.ts`.
- Schemas: `packages/schemas/src/api/payments/pix-receiver.ts` e
  `packages/schemas/src/api/payments/pix-receiver.test.ts`.
- Interface: `apps/web/app/(admin)/configuracoes/page.tsx` e
  `apps/web/components/settings/pix-receiver-form.tsx`.
- Uso no portal: `apps/api/src/payments/http/portal-pix.http.test.ts`,
  `apps/api/src/payments/application/portal-pix-service.test.ts` e
  `apps/web/app/(portal)/portal/contratos/`.

O teste manual do critério A4 permanece aberto, conforme o roteiro em [E18.md](../E18.md). Não considerar a entrega
operacionalmente validada até conferir o BR Code em aplicativo bancário.
