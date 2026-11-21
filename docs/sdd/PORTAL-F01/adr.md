# PORTAL-F01 — ADR: portal do cliente com camada própria no módulo `access`

Status: Proposta (aguarda aprovação do Joel por hash).
Relacionadas: ADR-0007 (isolamento do portal), ADR-0011 (sessão e `acesso`), ADR-0015 (harness), RFC-004 §4–§5.

## Contexto

O PRD-001 pede um portal só de leitura com entrada por CPF (RF-61..64). O schema do módulo `access`
(`apps/api/src/access/infra/schema.ts`) já tem `sessions`, `portal_access` e `access_logs`, mas o módulo não tem camada
`application` nem `http`: não existe guarda de sessão nem leitura de cookie na API. O módulo `people` não tem busca por CPF.
`lending` já calcula situação, saldo e parcelas em `assessLoan`, e `payments` expõe as alocações confirmadas. A ADR-0007
proíbe reaproveitar a resposta do ADMIN no portal.

## Decisão

1. **Sessão e entrada ficam em `access`.** Novas camadas `access/application` (serviço de sessão do portal) e `access/http`
   (controller `/portal/session` e guarda `PortalSessionGuard`). O guarda lê o cookie, busca `sessions` pelo SHA-256 do token,
   exige papel `CLIENT` e sessão válida, e injeta só o `personId` da sessão no handler. Assim um segundo fator, previsto na
   ADR-0011, entra depois sem mexer nas rotas.
2. **Consultas próprias por módulo, expostas em `public`.** `people/public` ganha `findPersonIdByCpf`; `lending/public` ganha
   a leitura de contratos de uma pessoa (lista e detalhe filtrados por `personId`), reusando `assessLoan`; `payments/public`
   ganha a leitura de pagamentos confirmados de um contrato (data, valor, forma). Nada disso devolve campo do ADMIN.
3. **DTO do portal separado.** Schemas Zod em `packages/schemas/src/api/portal/` com `z.strictObject` e lista fechada de
   campos (RFC-004 §5). O controller do portal monta a resposta só a partir desse DTO.
4. **Contrato alheio = 404.** Contrato que não é da pessoa da sessão responde igual a contrato inexistente.
5. **Limite por IP sobre `access_logs`.** O serviço conta as tentativas recentes do IP no índice `(ip, at)` antes de buscar o
   CPF; acima do limite grava `RATE_LIMITED` e responde 429. Sem tabela nova.
6. **Tela `/portal` em `apps/web`**, fora do grupo `(admin)`, consumindo só as rotas `/portal/*`.

## Consequências

- Positivas: isolamento verificável por teste (CA-09, CA-P4); nenhuma migração destrutiva; o limite reaproveita o log que já
  é obrigatório (RN-A04).
- Negativas: `access_logs` passa a ser lido no caminho de entrada (uma consulta indexada por tentativa); a contagem por IP não
  pega ataque distribuído em muitos IPs (ver pergunta 4 do PRD).
- Trava: rota do portal que importar DTO do ADMIN ou aceitar `personId` do cliente quebra o gate de dependências e o teste de
  isolamento.
- Dependência de decisão: duração da sessão, máscara do CPF e parâmetros do bloqueio ficam pendentes no PRD; o código lê esses
  valores de constantes nomeadas para trocar sem mudar o desenho.
