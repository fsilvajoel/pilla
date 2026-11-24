# E15-F06: web ADMIN, chave "Acesso ao portal" na ficha da pessoa (depende da E14)

Plano da feature. Cartão: E15-T11 (Haiku). Referências: PRD-001 RF-60, ADR-0013, `docs/plano/E15.md` D13, D14,
`docs/plano/E15-F03/plano.md`.

**Dependência explícita da E14:** a tela é do ADMIN logado; chama endpoints da F03, que exigem o login da E14.

## Escopo

Entra: um cartão "Acesso ao portal do cliente" na ficha da pessoa (`apps/web/app/(admin)/pessoas/[id]`), com uma chave
(`Switch` do `radix-ui`, o mesmo pacote dos componentes shadcn; o projeto não tem `components/ui/switch.tsx`) e a Server Action que chama `PUT /portal-access/{personId}`; leitura do estado por
`GET /portal-access/{personId}` (`apps/web/lib/api/portal-access.ts`, novo).

Fora: lista de pessoas com acesso; histórico; enviar o link ao cliente.

## Critérios de aceite

- A1: a ficha mostra o cartão com o estado atual ("Acesso liberado desde dd/mm/aaaa" ou "Acesso não liberado") e a chave.
- A2: ligar chama `PUT {enabled: true}`, mostra "Acesso liberado." e atualiza o estado; desligar mostra "Acesso
  desligado. O cliente sai do portal na hora."; erro da API aparece como toast (`sonner`) e
  também em linha no cartão (`role="alert"`), com a mensagem que `toActionError` devolve; a chave volta ao estado
  anterior.
- A3: pessoa sem CPF: a chave fica desligada e desabilitada com o texto "Cadastre o CPF para liberar o acesso." (se o acesso já estiver ligado no banco, a chave aparece ligada e pode ser desligada; corrigido em 24/11; e o 422
  `PERSON_WITHOUT_CPF` da API, se vier, mostra a mesma frase).
- A1b: `enabledAt` nulo com acesso ligado mostra "Acesso liberado" sem data; falha ao ler o estado mostra "Não foi
  possível ver o estado do acesso agora. Recarregue a página." e a chave desabilitada (refino 24/11).
- A4: um texto curto explica: "O cliente entra só com o CPF e só consegue ver os contratos dele."
- A5: revisão visual: ligar, desligar, sem CPF, erro; sem erro no console.

## Dependências

F03, **E14**, ficha da pessoa (E5/E9), E9-T13. Destrava F07B.
