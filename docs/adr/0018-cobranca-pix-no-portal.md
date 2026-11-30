# ADR-0018 — Cobrança Pix no portal com aviso de pagamento

| Campo | Valor |
|---|---|
| Status | Aceito (28/11/2026) |
| Data | 2026-11-28 |
| Origem | Pedido do Joel (28/11): fase 1 sem custo externo, recebedor pessoa física; altera em parte a [ADR-0011](0011-autenticacao-cpf-senha-sessao.md) (portal "somente leitura") |

## Contexto
O cliente consulta os contratos no portal, mas para pagar precisa pedir a chave por fora, e o administrador digita o
pagamento. Confirmação automática exige API de banco ou provedor de pagamento, que em geral pede CNPJ ou cobra tarifa.

## Decisão
1. O pilla monta o **Pix copia e cola estático** (BR Code) no servidor, sem serviço externo e sem biblioteca nova.
   Valor, recebedor e `txid` vêm do servidor; o navegador só escolhe o contrato e a opção.
2. A cobrança fica gravada em `payments.pix_charges`. Valor congelado na geração; vale até o fim do dia (Brasília).
   A mesma escolha com o mesmo valor, no mesmo dia, devolve a mesma cobrança enquanto ela não foi avisada; depois do
   aviso, a próxima cobrança é outra, com outro `txid`.
3. Opções: próxima parcela em aberto (`NEXT_INSTALLMENT`) ou todas as vencidas (`OVERDUE_TOTAL`), com encargos.
4. "Já paguei" cria um pagamento `PENDING_REVIEW`, `method PIX`, `channel PORTAL`. **Não altera saldo**: o dinheiro só
   conta depois que o ADMIN confere no extrato e confirma (RF-21). Auditoria com `actor_type CLIENT`.
5. Limites: um aviso pendente por contrato (índice único) e três avisos por pessoa por dia.
6. O módulo `payments` é dono dessa escrita; o resto do portal continua só leitura. Recebedor: conta do contrato →
   `accounts.pix_key_id` → chave e dono em `people`. Sem chave vinculada, a opção não aparece.
7. `payments` passa a ler `treasury/public` e `people/public`; `treasury` passa a ler `people/public`.
8. A geração fica atrás da porta `PixProvider`, para a fase 2 trocar a origem da cobrança sem mudar portal nem contrato.

## Consequências
- Custo zero e vale para pessoa física. A conferência continua manual (um toque).
- Quem souber o CPF de um cliente passa a ver a chave e o nome do recebedor e pode gerar aviso falso (L-08). O dano é
  limitado pelos itens 4 e 5. Recomenda-se chave aleatória na conta.
- Pix estático não garante pagamento único nem valor: pagar duas vezes, ou fora do prazo, é acertado pelo ADMIN.
- **Fase 2** (fora): cobrança dinâmica com webhook; depende de provedor que aceite pessoa física e de nova ADR.

## Alternativas consideradas
- **Provedor de pagamento já na fase 1**: baixa automática, mas há tarifa ou exigência de CNPJ. Fica para a fase 2.
- **Ler o extrato ou e-mail do banco**: frágil e guarda credencial bancária.
- **QR Code**: recusado na decisão original (ver a emenda de 30/11/2026 abaixo).

## Emenda 30/11/2026: QR Code como extra
Decisão do Joel: o QR Code entra como facilitação para quem abre o portal em outro aparelho. Vale só no detalhe do
contrato, depois da cobrança gerada, abaixo do copia e cola. O QR é desenhado no navegador (biblioteca `qrcode.react`,
SVG, correção M) a partir do BR Code exato; nenhum serviço externo recebe o código, então a chave segue sem sair para
terceiros (E18 D8). O copia e cola continua sendo a forma principal e não muda.
