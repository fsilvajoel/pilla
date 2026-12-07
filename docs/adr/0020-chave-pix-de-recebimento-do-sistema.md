# ADR-0020 — Chave Pix de recebimento única do sistema

| Campo | Valor |
|---|---|
| Status | Aceito (29/11/2026) |
| Data | 2026-11-29 |
| Origem | Correção do Joel (29/11) à E18; altera os itens 6 e 7 da [ADR-0018](0018-cobranca-pix-no-portal.md) |

## Contexto
A ADR-0018 buscava o recebedor na chave Pix de uma **pessoa**, vinculada à conta do contrato
(`accounts.pix_key_id` → `people`). O dono do produto corrigiu: há **uma única** chave Pix no sistema e ela pertence
ao gerenciador, não a uma pessoa. O objetivo é o cliente abrir o portal, ver os contratos em aberto e copiar o Pix do
próximo valor.

## Decisão
1. A **chave de recebimento** é uma configuração única do sistema: tipo (`CPF`, `CNPJ`, `EMAIL`, `PHONE`, `RANDOM`),
   chave, nome do recebedor (até 25 caracteres) e cidade (até 15). Não tem relação com pessoa alguma; reaproveita só a
   validação e a normalização de chave Pix dos contratos Zod.
2. Fica em `payments.pix_receiver`, uma linha só (garantida no banco). `payments` é o dono, porque é quem cobra.
3. `GET` e `PUT /settings/pix-key`, só ADMIN, com versão e `If-Match`. A auditoria guarda tipo, nome, cidade, versão e
   se a chave mudou, **nunca o valor da chave**, que também não vai para log. A tela fica em Configurações e recomenda
   chave aleatória.
4. A cobrança do portal usa essa configuração como recebedor. A conta do contrato continua dizendo onde o pagamento
   entra e só precisa estar ativa. Sem chave cadastrada, o portal não oferece Pix.
5. A cobrança grava a versão da chave (`pix_charges.receiver_version`), que entra no índice da cobrança do dia: salvar
   a configuração faz a próxima geração criar uma cobrança nova, em vez de devolver o código com o recebedor antigo.
6. `payments` não lê mais `people/public` para a cobrança e `treasury` deixa de ler `people/public`. O vínculo conta ↔
   chave sai da API e da tela Caixa. A coluna `accounts.pix_key_id` fica sem uso: não há migração destrutiva.
7. Na lista de contratos do portal, cada contrato aberto mostra o próximo valor (`NEXT_INSTALLMENT`) e copia o Pix ali
   mesmo; o detalhe continua com todas as opções.

## Consequências
- Um cadastro só; contas e fichas de pessoas deixam de interferir na cobrança.
- O vínculo antigo **não é migrado**: depois de aplicar as migrações, o ADMIN precisa cadastrar a chave. Até lá o
  portal não oferece Pix.
- Pagamentos de contas diferentes caem na mesma chave; a conferência continua no extrato da chave e a conta do
  pagamento continua sendo a do contrato.
- Permanece o que a ADR-0018 diz sobre exposição por CPF (L-08), agora com a chave única.

## Alternativas consideradas
- **Manter o vínculo por conta** e só trocar a origem da chave: continuaria permitindo várias chaves.
- **Chave em variável de ambiente**: o ADMIN não conseguiria trocar pela tela.
- **Migrar o vínculo antigo**: ele não tem um único valor garantido (uma chave por conta) e escrever de um módulo a
  partir de tabelas de outros fere a [ADR-0002](0002-monolito-modular.md).
