# Imagens de staging/produção (docs/dev/deploy.md). Contexto: raiz do repositório. Alvos: api e web.
FROM node:26.13.1-slim AS deps
WORKDIR /app
RUN npm install -g pnpm@12.18.0
COPY . .
# --ignore-scripts: o `prepare` (lefthook) precisa de git; argon2 traz binários prontos.
RUN pnpm install --frozen-lockfile --ignore-scripts

# A API roda TypeScript direto com tsx, por isso leva as dependências de desenvolvimento.
FROM deps AS api
ENV NODE_ENV=production APP_ENV=production PILLA_API_HOST=0.0.0.0 PILLA_API_PORT=3001
WORKDIR /app/apps/api
USER node
EXPOSE 3001
CMD ["sh", "-c", "node --import tsx scripts/migrate.mts && exec node --import tsx --eval \"import('./src/main.ts').then((m) => m.bootstrap(process.env))\""]

FROM deps AS web-build
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @pilla/web build

FROM web-build AS web
ENV NODE_ENV=production APP_ENV=production
WORKDIR /app/apps/web
RUN chown -R node:node .next
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
