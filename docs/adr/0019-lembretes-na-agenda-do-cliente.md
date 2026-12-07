# ADR-0019: lembretes de pagamento na agenda do cliente

| Campo | Valor |
|---|---|
| Status | Aceito (Joel, 2026-11-30) |
| Data | 2026-11-29 |
| Origem | pedido do Joel de 29/11/2026; [E19](../plano/E19.md) |

## Contexto
O cliente, quase sempre no celular, quer as datas de pagamento na agenda que já usa. Uma página web não grava na agenda sem confirmação nem sabe se o evento foi salvo. As fontes públicas divergem sobre o Google Agenda no Android abrir `.ics`. O portal já recebe todas as parcelas do contrato.

## Decisão
- Arquivo iCalendar (`.ics`) com um evento por parcela em aberto, gerado pelo Next com os dados que o portal já lê.
- Android: `.ics` ou link do Google Agenda, conforme a prova da [E19-F01](../plano/E19-F01/plano.md).
- Até a prova, o Android abre por padrão o link do Google Agenda (uma parcela por vez), com o `.ics` como alternativa.
- Evento neutro de dia inteiro, "Pagamento: parcela 3 de 10", sem valor nem dado pessoal. Alarmes do `.ics`: 9h da véspera e 9h do dia. O link do Google não aceita alarme: valem os avisos padrão da agenda do cliente. Sem banco, API ou dependência nova. O portal segue só leitura.

## Consequências
- O cliente confirma na agenda; não há estado "ativado".
- Evento salvo não acompanha pagamento, renovação ou renegociação; repetir pode duplicar em alguns aparelhos.
- Não substitui a cobrança automática (mensagens ativas), que segue fora do MVP.

## Alternativas
- **OAuth Google/Apple**: grava direto, mas exige credenciais, consentimento e guarda de tokens.
- **Assinatura `webcal`**: atualiza sozinha, mas exige endereço público com segredo, sem a sessão do portal. Candidata a fase 2.
- **RRULE**: um evento só, mas erra vencimentos de fim de mês.
