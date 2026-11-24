# E15-F02: revisão

## Nota 24/11 (DEF-010)
- O limite por IP (RN-A04, CA-09b) da API estava certo, mas a web não repassava o IP do cliente na entrada do portal, então o limite valia para todos juntos; corrigido no lado da web em `fix/def-010-portal-ip`. A API não mudou (`clientIp` + testes C1/C2). Ver `docs/pendencias/DEF-010.md`.
