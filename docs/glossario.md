# Glossário (português → código)

Fonte única dos nomes usados no código ([ADR-0012](adr/0012-idioma-codigo-ingles-docs-portugues.md)). Termo novo entra aqui **antes** de entrar no código.

## Módulos

| Documento | Código (módulo / schema do banco) |
|---|---|
| M0 Núcleo compartilhado | `core` (+ pacote `packages/finance` para cálculo) |
| M1 Pessoas | `people` |
| M2 Crédito | `lending` |
| M3 Recebimentos | `payments` |
| M4 Tesouraria | `treasury` |
| M6 Acesso | `access` |
| Portal do cliente | `portal` (front) |
| Futuros: M5 Risco, M7 Atendimento | `risk`, `messaging` |

## Entidades e campos

| Português | Código | Observação |
|---|---|---|
| Pessoa | `Person` | |
| Endereço | `Address` | |
| Chave PIX | `PixKey` | |
| Indicado por | `referredById` | |
| Contrato (de empréstimo) | `Loan` | "contract" evitado: confunde com contrato de API |
| Número do contrato | `loanNumber` | |
| Principal | `principal` | |
| Taxa de juros (ao mês) | `monthlyInterestRate` | |
| Parcela | `Installment` | |
| Cronograma | `schedule` | |
| Prévia (do contrato em rascunho) | `preview` (`LoanDraftPreview`) | calculada no navegador, não gravada ([RFC-008](rfc/RFC-008-previa-do-contrato-em-rascunho.md)) |
| Vencimento | `dueDate` | |
| 1º vencimento | `firstDueDate` | |
| Periodicidade | `frequency` = `{ unit, interval }` | `unit`: `DAY` \| `MONTH` |
| Desembolso | `disbursement` / `disbursedAt` | |
| Saldo devedor | `outstandingBalance` | calculado |
| Situação (em dia / em atraso) | `standing`: `CURRENT` \| `OVERDUE` | calculado |
| Encargos de atraso | `lateCharges` | |
| Multa | `lateFee` (`lateFeeRate`) | |
| Juros de mora | `lateInterest` (`lateInterestMonthlyRate`) | |
| Carência | `gracePeriodDays` | |
| Parâmetros padrão | `DefaultTerms` | |
| Passo de arredondamento | `roundingStep` | centavos; padrão 500 |
| Renovação | `Renewal` (`renew`) | |
| Renegociação | `Renegotiation` (`renegotiate`) | |
| Edição de contrato ativo | `LoanAmendment` (`amend`) | contrato ACTIVE sem pagamento ([ADR-0022](adr/0022-edicao-de-contrato-ativo-sem-pagamento.md)) |
| Motivo do bloqueio da edição | `LoanAmendBlock` | |
| Quitação / quitação antecipada | `payoff` / `earlyPayoff` | |
| Baixa como perda | `writeOff` | |
| Contrato de origem | `originLoanId` | |
| Valor capitalizado | `capitalizedAmount` | renegociação |
| Recuperação (pagamento após baixa) | `recovery` | |
| Pagamento | `Payment` | |
| Alocação (distribuição do pagamento) | `PaymentAllocation` (`allocate`) | |
| Desconto (na quitação) | `discount` (`discountCents`, `discountReason`) | só na quitação total, abate juros e encargos ([ADR-0024](adr/0024-desconto-na-quitacao-antecipada.md)) |
| Alocação do desconto | `DiscountAllocation` (`discountAllocations`) | por parcela: juros e encargos; principal nunca |
| Descontos concedidos | `discountsGranted` (`discountsGrantedCents`) | indicador da tesouraria (calculado) |
| Comprovante | `receipt` (arquivo: `Attachment`) | |
| Identificador da transação PIX | `pixEndToEndId` | |
| Estorno | `reversal` (`reverse`) | |
| Lançamento anulado | `voided` | o lançamento estornado e o estorno dele, casados por origem e componente: efeito zero em saldos e totais, mas continuam no extrato |
| Cobrança Pix | `PixCharge` | ADR-0018 |
| Chave Pix de recebimento | `PixReceiver` | única do sistema, do gerenciador; não é uma `PixKey` de pessoa (ADR-0020) |
| Opção da cobrança | `PixChargeOption`: `NEXT_INSTALLMENT` \| `OVERDUE_TOTAL` | próxima parcela; total vencido |
| Aviso de pagamento | `notify` | portal; vira `PENDING_REVIEW` |
| Identificador da cobrança | `txid` | |
| Copia e cola | `brCode` | |
| Lembrete de pagamento | `PaymentReminder` | evento na agenda do cliente; não é mensagem ativa (ADR-0019) |
| Canal do pagamento | `PaymentChannel`: `ADMIN` \| `PORTAL` | |
| Reforço (amortização extra do principal) | `prepayment` | pagamento `PREPAYMENT` em juros mensais ([RFC-006](rfc/RFC-006-juros-mensais-com-reforco.md)) |
| Valor da parcela informado | `installmentAmount` (`installmentAmountCents`) | contrato pela parcela (taxa OU parcela): total = parcela × n, juros = total − principal, taxa calculada ([DEC-E10-06](pendencias/DEC-E10-06.md)) |
| Parcela fixa | `fixedInstallment` (`fixedInstallmentCents`) | juros mensais; congelada no contrato |
| Principal não parcelado | `unscheduledPrincipal` | calculado: principal − parcelas gravadas − reforços |
| Dívida base | `baseDebt` | calculado: principal não parcelado logo depois do último reforço (sem reforço: o principal); fixa entre reforços (base B) |
| Base de juros | `interestBase`: `InterestBase` | ver enums; congelada no contrato |
| Cotação de reforço | `prepaymentQuote` | simulação antes/depois, sem gravar |
| Alocação sem parcela | `PaymentAllocation` com `installmentId` nulo | só principal (ADR-0023) |
| Conta base | `Account` | |
| Movimentação | `LedgerEntry` | |
| Aporte / Retirada | `CAPITAL_IN` / `CAPITAL_OUT` | |
| Capital comprometido | `committedCapital` | calculado |
| Anexo | `Attachment` | |
| Auditoria | `AuditLog` | |
| Acesso ao portal | `PortalAccess` | |
| Registro de acesso | `AccessLog` | |

## Enums

| Português | Código |
|---|---|
| **Modalidade** | `LoanType` |
| Parcelado com juros simples | `INSTALLMENT` |
| Parcela única | `SINGLE_PAYMENT` |
| Só juros · na tela: Juros mensais (com reforço) | `INTEREST_ONLY` |
| Personalizado | `CUSTOM` |
| **Status do contrato** | `LoanStatus` |
| Rascunho · Ativo · Quitado | `DRAFT` · `ACTIVE` · `PAID_OFF` |
| Renovado · Renegociado | `RENEWED` · `RENEGOTIATED` |
| Baixado como perda · Cancelado | `WRITTEN_OFF` · `CANCELLED` |
| **Status da parcela** (calculado) | `InstallmentStatus` |
| Aberta · Parcial · Paga | `OPEN` · `PARTIAL` · `PAID` |
| Vencida · Vencida parcial | `OVERDUE` · `OVERDUE_PARTIAL` |
| **Status do pagamento** | `PaymentStatus` |
| Pendente de conferência · Confirmado · Estornado | `PENDING_REVIEW` · `CONFIRMED` · `REVERSED` |
| **Base de juros** (RFC-006) | `InterestBase` |
| A: saldo atual · B: dívida base | `CURRENT_BALANCE` · `BASE_DEBT` |
| **Tipo do pagamento** (RFC-006) | `PaymentKind` |
| Normal · Reforço | `REGULAR` · `PREPAYMENT` |
| **Opção da cobrança Pix** de reforço (RFC-006) | `PixChargeOption` `PREPAYMENT` |
| **Método** | `PaymentMethod` |
| PIX · Boleto · Espécie · Transferência | `PIX` · `BOLETO` · `CASH` · `BANK_TRANSFER` |
| **Tipo de movimentação** | `LedgerEntryType` |
| Aporte · Retirada · Desembolso | `CAPITAL_IN` · `CAPITAL_OUT` · `DISBURSEMENT` |
| Recebimento · Estorno · Ajuste | `REPAYMENT` · `REVERSAL` · `ADJUSTMENT` |
| **Papel** | `Role`: `ADMIN` · `CLIENT` |
| **Tipo de alocação** | `AllocationKind` |
| Pagamento (dinheiro) · Desconto | `PAYMENT` · `DISCOUNT` |

## Eventos

| Português | Código |
|---|---|
| ContratoAtivado | `LoanActivated` |
| ContratoQuitado | `LoanPaidOff` |
| ContratoRenovado | `LoanRenewed` |
| ContratoRenegociado | `LoanRenegotiated` |
| ContratoBaixado | `LoanWrittenOff` |
| ContratoReaberto | `LoanReopened` |
| ContratoEditado | `LoanAmended` |
| DesembolsoEstornado | `LoanDisbursementReversed` |
| PagamentoConfirmado | `PaymentConfirmed` |
| PagamentoEstornado | `PaymentReversed` |
| ParcelaPaga | `InstallmentPaid` |
| ParcelaVencida | `InstallmentOverdue` |

## Funções de cálculo (RFC-002)

| Português | Código |
|---|---|
| `juros_simples` | `simpleInterest` |
| `dividir` | `splitEvenly` |
| `gerar_vencimentos` | `generateDueDates` |
| `gerar_cronograma` | `generateSchedule` |
| `encargos` | `calculateLateCharges` |
| `alocar` | `allocatePayment` |
| `saldo_devedor` | `outstandingBalance` |
| `valor_quitacao` | `payoffAmount` |
| `desconto_maximo` | `maxDiscount` |
| `alocar_quitacao_com_desconto` | `allocatePayoffWithDiscount` |
| `situacao` | `loanStanding` |
| `taxa_do_periodo` | `periodRate` |
| `arred` | `roundHalfUp` |
| `arred_passo` | `roundToStep` |
| parcela do período em juros mensais (RFC-006) | `nextOpenEndedInstallment` |
| gravar parcelas do período (lending) | `ensureOpenEndedInstallments` |
| projeção de juros mensais | `projectOpenEnded` |
| alocar em juros mensais | `allocateOpenEndedPayment` |
| saldo em juros mensais | `openEndedBalance` |
| reforço para quitar em N parcelas | `prepaymentToFinishIn` |
