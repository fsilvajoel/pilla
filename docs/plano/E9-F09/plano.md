# Plano E9-F09: cadastro e edição de pessoa (/pessoas/nova e /pessoas/[id]/editar)

Plano escrito no refinamento (rodada 1), **depois** da implementação (commit 340ff7f), a partir do cartão E9-T19 em
`docs/plano/E9.yaml` e do código. Fontes: PRD-001 RF-01 e RF-03, ADR-0013, RFC-004 §2 e §6, `docs/plano/E9.md` D4, D6,
D8 e D9, decisão do Joel de 20/11/2026 (`version` no corpo do PATCH; indicação fixa após o cadastro).

## Escopo

Entra (E9-T19): formulário com React Hook Form e o Zod de `@pilla/schemas` (`CreatePersonRequest`/`UpdatePersonRequest`,
nenhuma regra copiada para o web); Server Actions `createPersonAction`/`updatePersonAction` com `revalidatePath`;
indicador escolhido por busca (`searchPeopleAction`); erros por campo da API sob o campo; `DUPLICATE_CPF` no CPF;
`VERSION_CONFLICT` em toast; o antigo `components/person-form.*` vai para `components/people/`.

Fora: troca de indicador depois do cadastro (fixa, decisão de 20/11); exclusão de pessoa; endereços e PIX (F10).

## Arquivos de produção

Fora do fluxo de feature (ADR-0017, emenda de 19/11): telas `dispensa-estilo`; `person-form-request.ts` e `actions.ts`
têm teste unitário próprio. Os critérios abaixo são a lista da revisão visual.

| Arquivo | Domínio |
|---|---|
| `apps/web/components/people/person-form.tsx` | não |
| `apps/web/components/people/person-form-request.ts` | não |
| `apps/web/components/people/referrer-picker.tsx` | não |
| `apps/web/app/(admin)/pessoas/nova/page.tsx` | não |
| `apps/web/app/(admin)/pessoas/[id]/editar/page.tsx` | não |
| `apps/web/app/(admin)/pessoas/actions.ts` | não |

## Critérios de aceite

Molde fixo: entrada, domínio, saída, erro, fonte, camada.

### A1: cadastro válido vai para a ficha
- entrada: em `/pessoas/nova`, Nome completo, CPF válido, Telefone `+5511987654321`, indicador escolhido na busca; "Cadastrar".
- domínio: campos obrigatórios e opcionais (E-mail, Nascimento `AAAA-MM-DD`, Observações, indicador).
- saída: botão vira "Salvando…" durante o envio; toast "Pessoa cadastrada." e navegação para `/pessoas/{id}`; lista revalidada.
- erro: nenhum.
- fonte: RF-01; D4.
- camada: visual

### A2: validação no formulário e na API
- entrada: CPF com dígito errado, telefone fora do formato, nome vazio.
- domínio: regras do Zod de `@pilla/schemas`.
- saída: mensagem sob cada campo inválido e o alerta "Confira os campos do cadastro.", sem chamar a API; se a API devolver 400 com erros por campo, eles aparecem sob os campos.
- erro: erro da API sem campo mostra a mensagem da API no alerta do formulário (role=alert).
- fonte: D8; RFC-004 §6.
- camada: visual

### A3: CPF repetido
- entrada: cadastrar com CPF de pessoa já existente.
- domínio: 409 `DUPLICATE_CPF`.
- saída: o detalhe da API ("CPF já cadastrado.") sob o campo CPF; o formulário continua preenchido.
- erro: nenhum.
- fonte: D8; resposta do Joel na fila de PM (E5-T06).
- camada: visual (coberto também pelo e2e da F11)

### A4: indicador por busca
- entrada: digitar 2 ou mais letras em "Buscar por nome ou CPF (opcional)".
- domínio: menos de 2 caracteres; com resultados; sem resultados; falha da API.
- saída: "Buscando…" durante a busca; até 8 resultados em "Resultados da busca"; escolher um mostra o indicador com "Remover"; menos de 2 caracteres ou falha não mostram lista.
- erro: falha da busca vira lista vazia (sem bloquear o cadastro).
- fonte: RF-01 (indicação); done do E9-T19.
- camada: visual

### A5: edição com versão
- entrada: em `/pessoas/{id}/editar`, mudar o telefone e "Salvar".
- domínio: `version` atual e desatualizada; pessoa com e sem indicador.
- saída: toast "Pessoa atualizada." e volta à ficha com o dado novo; o indicador aparece só como texto "Indicado por X (não muda após o cadastro).".
- erro: 409 `VERSION_CONFLICT` mostra o toast "Esta pessoa foi alterada por outra pessoa. Recarregue a página e tente de novo."; id inexistente mostra a página não encontrada.
- fonte: RF-03; decisões do Joel de 20/11 (`version` no corpo; indicação fixa).
- camada: visual

### A6: estados vazio, carregando e erro
- entrada: abrir as duas rotas; abrir a edição com a API lenta e com a API parada; salvar com a API parada.
- domínio: carregamento, falha ao abrir, falha ao salvar.
- saída: cadastro abre vazio; edição abre preenchida, com Skeleton da ficha (`[id]/loading.tsx`) enquanto carrega; falha ao salvar mostra mensagem no alerta do formulário e mantém os dados.
- erro: falha ao **abrir** a edição cai na tela de erro padrão do Next (sem `error.tsx`): **DEF-008**.
- fonte: done do E9-T19 ("empty, loading and error states render").
- camada: visual

### A7: cancelar e console
- entrada: "Cancelar" nas duas rotas; percorrer A1 a A6.
- domínio: toda a tela.
- saída: "Cancelar" volta à página anterior; nenhum erro no console.
- erro: nenhum.
- fonte: done do E9-T19.
- camada: visual

## Riscos
- O cartão pedia `redirect` no servidor; o código navega no cliente (`router.push`) depois do toast. Efeito igual para o
  usuário; aceito no refino.
- O cartão fala de "máscaras de CPF e telefone só de exibição": o formulário não mascara a digitação (só placeholders).
  Pendência de PM (ver `revisao.md`).
