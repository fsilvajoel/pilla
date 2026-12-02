# EXP-001: validar o pagamento Pix e receber comprovante pelo portal

| Campo | Valor |
|---|---|
| Status | Exploração: **não implementar** sem PRD/ADR aprovados |
| Data | 30/11/2026 |
| Origem | Pedido do Joel, depois da fase 1 da cobrança Pix ([E18](../plano/E18.md)) |
| Relacionados | [ADR-0018](../adr/0018-cobranca-pix-no-portal.md), [ADR-0020](../adr/0020-chave-pix-de-recebimento-do-sistema.md), [ADR-0011](../adr/0011-autenticacao-cpf-senha-sessao.md), [PRD-001](../prd/PRD-001-mvp-gestao-emprestimos.md) (RF-63) |

## Problema
Hoje o cliente copia o Pix no portal, paga e toca em "Já paguei". O pagamento fica `PENDING_REVIEW` até o ADMIN
conferir no extrato. Queremos facilitar a conferência (comprovante pelo portal) e, se possível, validar o recebimento.

**Premissa:** comprovante pode ser falsificado e não prova que o dinheiro entrou. Quem prova é o extrato ou a API da
instituição que recebe.

## O que já existe
- Tabela `core.attachments` (tipo `RECEIPT`, `sha256`, `storage_key`) e contrato de anexo em
  [attachment-upload-url.ts](../../packages/schemas/src/api/core/attachment-upload-url.ts) (PDF e imagens, 10 MiB).
- `payments.payments` tem `receipt_attachment_id` e `pix_end_to_end_id` (único quando preenchido), ainda sem uso.
- Falta: rota de envio, armazenamento e telas. O ambiente local só sobe o Postgres.

## Opções
| Opção | O que resolve | Prova recebimento? | Esforço |
|---|---|---|---|
| Anexar comprovante, ADMIN confere | facilita a conferência | não | P a M |
| ID da transação (E2E, "E…", 32 caracteres) | barra ID repetido; ajuda a casar com o extrato | não | P |
| Modelo de IA local lê o comprovante (não testado) | preenche campos para o ADMIN | não | M |
| Importar extrato (OFX/CSV) | sugere o que confirmar | **sim** | M |
| E-mail de aviso do banco | automático, porém frágil (descartado na ADR-0018) | parcial | M a G |
| API da instituição ou provedor | baixa automática; não confirmada para pessoa física | sim | G |

## Proposta em fases (ainda não decidida)
1. **Comprovante:** envio opcional de 1 arquivo no "Já paguei"; só o ADMIN abre ("ver comprovante" em Pagamentos), com
   o aviso "confira no extrato antes de confirmar". Fora: leitura automática, extrato, baixa automática.
2. **Extrato:** importar OFX/CSV e casar por E2E ou `txid`, ou por valor, data e pagador, **só sugerindo** a
   confirmação. O campo E2E entra aqui (a análise o sugeria na fase 1; adiado por ser incômodo digitar no celular).
3. **Opcional:** IA local pré-preenche os dados do comprovante.

### Antes da fase 1
- **Segundo fator no portal** (ex.: data de nascimento, previsto na ADR-0011): hoje o acesso é só por CPF.
- Envio: limite de 5 MB, tipo conferido pelos bytes, imagem regravada (remove metadados), download como anexo com
  `nosniff`, limite diário.
- Armazenamento: sugestão de guardar no Postgres (mesmo backup, sem serviço novo); muda a RFC-003 e pede ADR.
- Backup diário definido e testado.
- LGPD: prazo de retenção; depois, apagar o arquivo e manter o hash.
- Documentos: o PRD deixa o envio pelo portal fora do MVP; o RF-63 e a ADR-0011 seguem valendo para exibição.
- Repositório público: testes só com arquivos gerados, nunca comprovante real.

## Instituições: integração para pessoa física
Pesquisa na web em 30/11/2026, não reconferida. Várias páginas só foram vistas por resumo de busca ou são de
terceiros. **Em nenhuma ficou confirmado que o extrato traz o `txid` do QR estático ou o E2E.**

| Instituição | Achado | Avaliação |
|---|---|---|
| Sicredi | API de extrato; a adesão cita CPF ou CNPJ (pessoa física não confirmada), exige certificado; API Pix documentada para PJ; Pix com tarifa zero na tabela consultada | melhor potencial |
| Nubank | sem API para pessoa física encontrada; OFX/CSV pelo app (terceiros); Pix grátis segundo o blog | mais simples |
| PagBank | OFX/CSV, inclusive automático por e-mail; API com liberação incerta; "venda" por QR pode custar até 1,89% | boa, risco de taxa |
| BTG | extrato PDF/Excel; API encontrada só para empresas | fraca |
| Santander | extrato Excel/CSV só pelo app (fonte fraca); API para empresas | fraca |
| XP | contrato restringe operações de terceiros | evitar |
| 99Pay | sem API nem exportação encontradas | evitar |
| Wise | política (versões Reino Unido e EUA) veda pagamento comercial em conta pessoal | descartar |

- **Tarifa (Banco Central):** do 31º Pix recebido no mês por chave ou QR estático, a instituição **pode** cobrar da
  pessoa física; com QR dinâmico, desde o primeiro. Vigência do texto em 2026 não confirmada na fonte oficial.
- **Meu Pluggy** (Open Finance grátis, atualiza a cada 24 h): proíbe uso comercial, logo não serve; plano pago caro.
- Termos sobre recebimento recorrente em conta pessoal não foram lidos em todas: ausência de proibição encontrada não
  é permissão.

Fontes:
[Res. BCB 19/2020 (cópia)](https://setrerj.org.br/wp-content/uploads/2020/10/resolucao19.pdf) ·
[Regulamento do Pix (cópia)](https://www.legisweb.com.br/legislacao/?id=399908) ·
[nota do governo sobre tarifa](https://www.gov.br/secom/pt-br/fatos/brasil-contra-fake/noticias/2024/governo-federal-nao-mudou-regras-de-tarifa-para-pix) ·
[Sicredi, extrato](https://developers.sicredi.com.br/public/docs/getting-started-current-account) ·
[Sicredi, Pix](https://developers.sicredi.com.br/public/docs/getting-started-pix) ·
[PagBank, extrato por e-mail](https://faq.pagbank.com.br/duvida/como-receber-o-extrato-da-conta-pagbank-automaticamente-por-e-mail/2045) ·
[PagBank, taxas](https://faq.pagbank.com.br/duvida/o-pix-cobra-taxas/1160) ·
[Nubank, Pix](https://blog.nubank.com.br/pix-tudo-sobre/) ·
[Wise, política](https://wise.com/acceptable-use-policy) ·
[Meu Pluggy](https://docs.pluggy.ai/pt/docs/guides/meu-pluggy-personal-use)

## Próximos passos
1. **Teste real de baixo valor** pelo copia e cola do portal, no Sicredi e no Nubank: exportar OFX/CSV e ver `txid`,
   E2E, pagador e tarifa. Os extratos ficam **fora do repositório**.
2. **Perguntar à cooperativa Sicredi:** libera as APIs de extrato e Pix para CPF? Custo? O QR estático aciona o aviso
   automático (webhook)? Há tarifa após o 30º Pix? Permite recebimento recorrente?
3. Com os resultados, escrever a ADR da fase escolhida (importar arquivo reabre uma alternativa da ADR-0018).

## Perguntas em aberto (Joel)
1. Qual instituição vai receber? (depende dos passos 1 e 2)
2. Incluir a data de nascimento no acesso ao portal? Os clientes precisam tê-la cadastrada.
3. Depois do contrato quitado, por quanto tempo guardar o comprovante?
