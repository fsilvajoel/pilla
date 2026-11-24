# Refinamento funcional E9-F05

refinador: refiner
rodada: 1

## Requisitos
- [x] Todo `A<n>` é observável e está no molde fixo (entrada, domínio, saída, erro, fonte, camada).
- [x] Toda regra tem fonte; toda entrada externa tem linha na tabela de domínio, com rejeição e erro exato.
- [x] Contrato, arquivos de produção, dependências e arquivos de teste previstos bastam para escrever os testes e implementar sem adivinhar.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T09 | ajustado | ajustado |
| E9-T10 | ajustado | ajustado |

## Veredito
ajustado

## Mudanças
- `docs/plano/E9-F05/plano.md` (A2): completou a ficha literal, IDs, telefones, CPFs, endereços, PIX e timestamps do seed (fonte: contrato c1f5148 e decisões do Joel de 20/11/2026).
- `docs/plano/E9-F05/plano.md` (A3/C3): informou os valores literais e a ordenação por `createdAt asc, id asc` (fonte: decisão do Joel e RFC-005 §3).
- `docs/plano/E9-F05/plano.md` (A4/C4): separou pessoa inativa e indicado importado com CPF nulo, preservando `active:false` em resumos (fonte: decisão do Joel de 20/11/2026 e RN-P01).
- `docs/plano/E9-F05/plano.md` (A6/C6): definiu a contagem por `client.query` do PGlite e o limite `<= 4`, incluindo cenário sem relacionamentos (fonte: card E9-T10 e ausência de N+1).
- `docs/plano/E9-F05/plano.md`: removeu arquivos de outras features e deixou somente os quatro arquivos de produção desta feature (fonte: escopo da E9-F05).
- `docs/plano/E9-F05/plano.md`: separou divergências com outras features das pendências de PM (fonte: revisão funcional).
- `docs/plano/E9.yaml` (E9-T09): removeu `contracts`, alinhou o `done` aos C1–C6 e incluiu o ajuste protegido de C8/A8 em `allowedPaths` (fonte: contrato c1f5148 e decisões do Joel).
- `docs/plano/E9.yaml` (E9-T10): limitou `allowedPaths`, alinhou `protectedTests`, `readFirst`, `refs` e `done` ao plano (fonte: plano da E9-F05 e decisões do Joel).

## Pendências de PM
- nenhuma; a fila `pm_queue` não foi alterada.

## Revisão de consistência (20/11)
- Formato de `plano.md` alinhado ao dos planos commitados (`- entrada:` sem negrito; separador da tabela de produção).
- IDs A1..A6 / C1..C6 de `plano.md`, `estado.json` e dos cartões E9-T09/E9-T10 conferidos: batem.
## Pendências
- Decisões do Joel de 20/11 citadas no plano (ficha sem `contracts` (D7 de `E9.md` ainda fala em bloco "Contratos" vazio, que é do front), CPF nulo apenas nos resumos) não estão registradas em `E9.md` nem em `pendencias-pm.md`; `E9.md` D9 e RFC-004 §2/§6 ainda exigem `If-Match`. Registrar antes da etapa tests.
- `person-detail.ts` (`personDetailResponse`) só existe no commit c1f5148 / branch `exp/e9-contracts`, não neste branch; o E9-T09/T10 não têm `packages/schemas` em `allowedPaths`. Mesma dependência da E9-F04.
- Sem esboço de E9-F05 (stub da ficha) no repositório; a etapa tests precisa dele.

---

# Revisão dos testes E9-F05 (etapa `testReview`)

revisor: Claude Sonnet (revisão independente, 24/11/2026). Só leitura; nenhum código ou teste alterado.
arquivo: `apps/api/src/people/http/person-sheet.http.test.ts`.

## Veredito: approved (sem bloqueante; 4 importantes)

## Cobertura dos critérios
| Critério | Teste | Situação |
|---|---|---|
| A1 (C1) | ficha vazia exata, sem `email`, `birthDate`, `notes`, `contracts` | coberto |
| A2 (C2) | indicador, dois indicados, endereços e PIX com principal criado depois do secundário; `toEqual` exato | coberto, ver I1 e I2 |
| A3 (C3) | sem principal, ordem por `createdAt`; empate de `createdAt` desempata por id | coberto, ver I2 |
| A4 (C4) | inativa sem opcionais; indicado importado com `cpf: null`; indicador inativo | coberto, ver I3 |
| A5 (C5) | UUID v4 e texto dão 400 exato, v7 inexistente dá 404 exato | coberto |
| A6 (C6) | contagem de `client.query` na requisição, com e sem relacionamentos, `<= 4` e `> 0` | coberto, ver nit |

PGlite migrado e `AppModule` real; sem mock de comportamento (o spy só conta chamadas, sem substituir). Asserções exatas; o teste de consultas usa dados com 2 indicados, 2 endereços e 2 PIX, o que denuncia um N+1.

## Achados
### Importante
- **I1: opcionais preenchidos da pessoa não são testados.** A ficha só é checada com `email`, `birthDate` e `notes` ausentes; nunca com os três preenchidos (o teste de F03 cobre o GET básico antigo, não a ficha). Um mapeamento que perca `birthDate` na ficha passa. Correção: caso com os três opcionais e `toEqual` completo.
- **I2: ordenações não distinguem o critério.** (a) Indicados: Bruno e Diana têm ids em ordem igual à do nome e foram inseridos em ordem inversa, mas nome e id coincidem, então ordenar só por id passaria; falta par em que `lower(full_name)` e `id` discordem e um nome com caixa/acento diferente (ex.: "álvaro" antes de "Bruno"). (b) Endereços e PIX: em C3 `createdAt` e id concordam (T1 com id 010, T2 com id 011), então ordenar só por id passa; falta caso com `createdAt` mais antigo no id maior. Correção: acrescentar esses dois casos.
- **I3: A4 pede indicado inativo preservado, só o indicador inativo é testado.** Acrescentar `{ ...bruno, active: false }` e esperar `active: false` em `referrals`.
- **I4: isolamento entre pessoas não testado.** Só Ana tem endereços e PIX; nada prova que a ficha não traz endereço, PIX ou indicados de outra pessoa (filtro `person_id` / `owner_person_id` trocado passaria). Correção: semear um endereço e uma chave de Carlos e conferir que ficam fora da ficha de Ana.

### Nit
- C6: o filtro `!JSON.stringify(call[0]).includes('\\"access\\"')` exclui as consultas de sessão por texto do SQL, frágil se o schema `access` for renomeado. Preferir contar a partir de um marcador (ex.: só consultas a `people.`).
- C5 não confere `errors` com `field: "param"` (outros arquivos conferem).
- Estado: `scenarios` vazio e sem `testShas`.
