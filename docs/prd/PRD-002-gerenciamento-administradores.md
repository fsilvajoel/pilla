# PRD-002 — Gerenciamento de administradores

| Campo | Valor |
|---|---|
| Status | Rascunho para validação |
| Dono | Joel |
| Criado | 2026-12-16 |
| Relacionados | [PRD-001](PRD-001-mvp-gestao-emprestimos.md), [RFC-001](../rfc/RFC-001-dominios-e-integracao.md), [RFC-004](../rfc/RFC-004-api-e-eventos.md), [RFC-005](../rfc/RFC-005-modelo-fisico-banco.md), [ADR-0007](../adr/0007-controle-de-acesso-por-papeis.md), [ADR-0011](../adr/0011-autenticacao-cpf-senha-sessao.md), [ADR-0012](../adr/0012-idioma-codigo-ingles-docs-portugues.md) |

---

## 1. Contexto e problema

O Pilla possui o papel `ADMIN` e uma conta administrativa inicial, criada diretamente no banco. Não há uma interface para consultar ou manter contas administrativas. Para adicionar ou remover um administrador, é necessário intervir manualmente no banco, o que dificulta a operação e aumenta o risco de erro.

O módulo de acesso já é responsável por usuários, papéis e sessões. O modelo físico prevê `access.admin_users` com login único, hash de senha, estado ativo e último acesso. O fluxo de autenticação administrativa existente usa login e senha, hash Argon2id e sessão no servidor.

## 2. Objetivo

Permitir que administradores autenticados gerenciem as contas do papel `ADMIN` pela aplicação, sem intervenção direta no banco, preservando a autenticação, as sessões e a auditoria existentes.

**Resultado esperado:** a conta inicial e as novas contas administrativas podem ser consultadas e mantidas por uma interface administrativa, sem permitir que a última conta ativa seja desativada.

## 3. Usuários e necessidades

| Usuário | Necessidade |
|---|---|
| Administrador autenticado | Consultar as contas administrativas e seu estado. |
| Administrador autenticado que cadastra outra conta | Criar uma conta com login único e senha inicial. |
| Administrador autenticado que mantém uma conta | Alterar o login, redefinir a senha de outra conta e ativar/desativar contas com confirmação clara. |
| Administrador que acessa o sistema | Continuar usando a mesma autenticação de login e senha; não ter a senha ou seu hash expostos na interface. |

## 4. Escopo

### Incluído

- Tela autenticada para listar e consultar contas `ADMIN`.
- Busca por login e filtro por estado ativo/inativo.
- Cadastro de conta com login e senha inicial definidos pelo administrador que a cria.
- Edição de login.
- Alteração da própria senha pelo respectivo administrador, conforme o fluxo de autenticação existente.
- Redefinição da senha de outro administrador por um administrador autenticado.
- Ativação e desativação de contas existentes; desativar não apaga o registro.
- Bloqueio da desativação da última conta ativa.
- Encerramento das sessões de uma conta desativada.
- Auditoria das alterações, conforme RN-A03 do PRD-001.
- Inclusão do acesso à tela na navegação administrativa existente.

### Fora de escopo

- Gerenciar contas `CLIENTE`, pessoas ou acessos ao portal do cliente.
- Criar novos papéis, permissões granulares ou níveis de administrador.
- Exclusão física de contas.
- Convites ou recuperação de senha por e-mail, notificações e dependência de serviço de e-mail.
- Autenticação multifator, alteração do mecanismo de login ou mudança da política geral de autenticação.
- Operações em lote, exportação de dados ou histórico de auditoria dedicado na interface.
- Cadastro de nome, e-mail ou outros dados de perfil: a conta será identificada pelo login.

## 5. Requisitos funcionais

IDs estáveis: devem ser citados nos planos, testes e PRs desta feature.

### Listagem e consulta

- **RF-80** Um administrador autenticado acessa a tela de gerenciamento e consulta as contas `ADMIN`.
- **RF-81** A listagem apresenta, no mínimo, login, estado (ativo/inativo), data de criação e último acesso, quando houver.
- **RF-82** O administrador pode pesquisar por login e filtrar por estado ativo/inativo. A busca não diferencia maiúsculas de minúsculas.
- **RF-83** A listagem apresenta estado vazio quando não houver resultados, estado de carregamento e erro explícito quando não for possível carregar os dados.
- **RF-84** A senha e o hash da senha nunca são apresentados na listagem, no detalhe, em respostas de erro ou em logs/auditoria.

### Cadastro e edição

- **RF-85** Um administrador autenticado pode criar outra conta `ADMIN`, informando login único e senha inicial. A senha deve ser confirmada no formulário e processada conforme os controles de autenticação existentes.
- **RF-86** Um administrador autenticado pode alterar o login de uma conta existente. O sistema informa conflitos de login sem substituir ou revelar dados de outra conta.
- **RF-87** Um administrador pode alterar a própria senha pelo fluxo seguro de alteração de senha disponível na aplicação.
- **RF-88** Um administrador autenticado pode redefinir a senha de outra conta administrativa. A senha atual não é exibida nem recuperável.
- **RF-89** Um administrador autenticado pode reativar uma conta desativada.

### Desativação

- **RF-90** Um administrador autenticado pode desativar uma conta, após confirmação explícita, desde que permaneça ao menos uma conta `ADMIN` ativa.
- **RF-91** Desativar uma conta encerra suas sessões ativas e impede novos logins. A conta e seus dados de auditoria são preservados.
- **RF-92** O administrador não pode desativar a última conta `ADMIN` ativa. A ação é recusada também se duas ou mais tentativas concorrentes poderiam deixar o sistema sem conta ativa.
- **RF-93** A conta administrativa inicial existente é apresentada na listagem e pode ser gerenciada pelas mesmas regras das demais contas.

## 6. Regras de negócio

- **RN-A06** O módulo gerencia somente contas com papel `ADMIN`; o papel não pode ser alterado por esta funcionalidade.
- **RN-A07** Login é obrigatório e único entre contas administrativas. A comparação para unicidade e busca não diferencia maiúsculas de minúsculas; espaços no início e no fim são removidos antes da validação e gravação.
- **RN-A08** Senhas são credenciais secretas: nunca podem ser consultadas, retornadas depois do cadastro, registradas em logs ou incluídas no antes/depois da auditoria. Armazenamento e validação seguem o padrão adotado pelo acesso ADMIN (Argon2id).
- **RN-A09** A senha inicial é definida pelo administrador que cria a conta. Não há envio de senha ou link por e-mail neste escopo.
- **RN-A10** Redefinir a senha de outra conta encerra as sessões daquela conta, exigindo novo login. A alteração da própria senha segue as regras de sessão existentes; o comportamento final deve ser consistente com esse fluxo.
- **RN-A11** Desativar uma conta é uma operação lógica e reversível; não apaga conta, histórico de acesso ou registros de auditoria.
- **RN-A12** Nenhuma operação pode deixar o sistema sem pelo menos uma conta `ADMIN` ativa, inclusive em atualizações concorrentes.
- **RN-A13** Toda criação, alteração de login, redefinição de senha, ativação ou desativação é auditada com o ator, a ação e a conta afetada, sem registrar senha ou hash (RN-A03).
- **RN-A14** Somente uma sessão `ADMIN` válida pode consultar ou executar operações deste módulo. A autorização é verificada no servidor, não apenas por ocultação de controles na interface.

## 7. Fluxos principais

### Cadastrar administrador

1. O administrador abre a tela de gerenciamento e escolhe **Novo administrador**.
2. Informa login, senha inicial e confirmação da senha.
3. O sistema valida os campos e a unicidade do login.
4. Em caso de sucesso, a nova conta aparece ativa na listagem; nenhum segredo é exibido novamente.
5. Em caso de erro, a interface identifica o campo ou conflito e preserva os valores não secretos para correção, sem repopular a senha.

### Atualizar conta ou senha

1. O administrador escolhe uma conta na lista.
2. Pode atualizar o login ou iniciar uma redefinição de senha de outra conta.
3. A redefinição exige confirmação da ação, não mostra nem retorna a senha armazenada e encerra as sessões da conta afetada.
4. Para trocar a própria senha, o administrador usa o fluxo de alteração de senha da própria conta, com os controles de autenticação existentes.

### Desativar ou reativar conta

1. O administrador solicita a desativação de uma conta ativa.
2. A interface informa o login afetado e que as sessões serão encerradas, e solicita confirmação.
3. O servidor verifica, de forma atômica, que a operação não desativará a última conta ativa.
4. Se permitida, a conta é desativada e as sessões são encerradas. Se for a última conta ativa, a alteração não ocorre e a interface informa o motivo.
5. Uma conta desativada pode ser reativada por outro administrador ativo.

## 8. Experiência e interface

- A tela integra-se à navegação ADMIN existente, no grupo **Ferramentas**, como **Administradores**.
- Segue a hierarquia de página usada no ADMIN: `PageHeader`, tabela compartilhada, busca, estados vazios e ações contextuais.
- Usa componentes Shadcn/UI e tokens do design system já adotado, respeitando os princípios de Material Design já refletidos pela aplicação; não cria paleta, tipografia ou componentes visuais paralelos.
- Em telas estreitas, a listagem e as ações permanecem utilizáveis sem exigir rolagem horizontal sempre que possível; ações destrutivas ficam claramente separadas das ações comuns.
- Formulários têm rótulos visíveis, mensagens associadas aos campos, foco e navegação por teclado, estados de envio e confirmação acessível.
- A desativação e a redefinição de senha usam confirmação adequada à consequência da ação. Não exibir senha em diálogo de sucesso.
- Estados de carregamento, vazio, sucesso e falha seguem os padrões visuais e textuais já usados no painel.

## 9. Requisitos não funcionais

- **Segurança:** autenticação e autorização obrigatórias no servidor para cada consulta e mutação; validação de entrada; segredo nunca incluído em resposta, URL, log ou auditoria.
- **Integridade:** login único e proteção contra desativar a última conta ativa são garantidos no servidor e no armazenamento, inclusive sob concorrência.
- **Auditoria:** alterações vinculadas ao administrador autenticado, de acordo com o padrão existente.
- **Usabilidade:** interface responsiva e acessível por teclado, com mensagens claras e sem sucesso aparente quando uma operação falhar.
- **Compatibilidade:** as contas e sessões seguem o modelo atual do módulo de acesso; não há migração que apague ou recrie a conta administrativa existente.
- **Consistência:** textos de interface em pt-BR; nomes de código em inglês, conforme ADR-0012.

## 10. Critérios de aceite

- **CA-ADM-01** Uma sessão ADMIN válida consegue abrir a tela e visualizar a conta administrativa existente; uma sessão de CLIENTE ou visitante não consegue consultar nem alterar dados administrativos.
- **CA-ADM-02** A listagem exibe login, estado, criação e último acesso disponível; busca e filtro retornam resultados coerentes, inclusive com diferenças de caixa no login pesquisado.
- **CA-ADM-03** Uma nova conta é criada com login válido e senha inicial confirmada; o login duplicado, inclusive com diferença apenas de maiúsculas/minúsculas ou espaços externos, é recusado com mensagem clara.
- **CA-ADM-04** A conta criada consegue autenticar pelo fluxo ADMIN existente; credencial inválida não autentica.
- **CA-ADM-05** Um administrador consegue alterar o login de uma conta sem conflito; tentativas de usar login já ocupado são recusadas sem alterar a conta.
- **CA-ADM-06** Um administrador consegue redefinir a senha de outra conta; após a operação, a senha anterior não autentica, a nova senha permite login e sessões anteriores da conta não continuam válidas.
- **CA-ADM-07** A alteração da própria senha segue o fluxo existente e não expõe a senha em tela, resposta, log ou registro de auditoria.
- **CA-ADM-08** Uma conta desativada não consegue iniciar sessão; suas sessões ativas são invalidadas; a conta pode ser reativada por outro administrador ativo.
- **CA-ADM-09** A última conta ativa não pode ser desativada. Sob tentativas concorrentes, permanece ao menos uma conta ADMIN ativa.
- **CA-ADM-10** Criação, edição, redefinição de senha, ativação e desativação deixam registros de auditoria com ator e conta afetada, sem senha ou hash.
- **CA-ADM-11** A tela mantém os padrões do design system, apresenta estados de carregamento/vazio/erro e pode ser operada por teclado em layouts desktop e estreito.

## 11. Métrica de sucesso

- Administradores conseguem cadastrar, consultar, atualizar, desativar e reativar contas pela interface, sem intervenção direta no banco.
- Nenhum teste de fluxo permite acesso de CLIENTE nem deixa o sistema sem uma conta administrativa ativa.
- Nenhum segredo de autenticação aparece em respostas, logs ou auditoria.

## 12. Dependências e observações para a RFC

- Reutilizar o módulo `access`, o fluxo de sessão ADMIN e os padrões de autenticação definidos em [RFC-004](../rfc/RFC-004-api-e-eventos.md) e [RFC-005](../rfc/RFC-005-modelo-fisico-banco.md).
- A RFC da feature deve definir os detalhes técnicos para garantir unicidade de login sem distinção de caixa e a proteção atômica da última conta ativa.
- A RFC deve especificar a integração do reset de senha com o gerenciamento de sessões, preservando os requisitos deste PRD.
- A política de força e tamanho de senha deve ser a mesma do acesso ADMIN existente; não criar política paralela nesta feature.
- O design deve reutilizar `PageHeader`, tabela compartilhada, componentes de formulário e diálogos existentes, confirmando a composição final durante a especificação da UI.

## 13. Decisões de produto registradas

| Decisão | Resultado |
|---|---|
| Identificação da conta | Somente username/login; sem nome ou e-mail. |
| Senha inicial | Definida no formulário pelo administrador que cria a conta; sem convite por e-mail. |
| Gestão de senha | Cada administrador pode alterar a própria senha; um administrador também pode redefinir a senha de outra conta. |
| Remoção da conta | Desativação reversível, sem exclusão física; sessões encerradas; não permitir desativar a última conta ativa. |

---

**Próximo passo:** validação/aprovação do PRD pelo dono do produto. Este documento em rascunho não autoriza implementação; detalhes técnicos seguem para RFC após aprovação.
