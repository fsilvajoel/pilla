// Semeia dados de demonstração (pessoas, aporte e contratos em vários estados) para teste manual das telas.
// Sobe a API em processo, sem exigir login (autenticação desligada só aqui), numa porta livre, e usa só as rotas
// públicas. Idempotente e sem apagar dados. Recusa DATABASE_URL fora de localhost, como seed.mts e seed-admin.mts.
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module.ts";
import { configureApp } from "../src/core/http/configure-app.ts";
import { fetchClient, seedDemo } from "../src/demo/seed-demo.ts";

const ALLOWED_HOSTS: readonly string[] = ["127.0.0.1", "localhost"];

function readDatabaseUrl(): string {
  const raw = process.env["DATABASE_URL"]?.trim() ?? "";
  if (raw === "") throw new Error("DATABASE_URL ausente ou vazia");
  const url = new URL(raw);
  if (!ALLOWED_HOSTS.includes(url.hostname)) {
    throw new Error("o seed só roda em banco local: o host deve ser 127.0.0.1 ou localhost");
  }
  return raw;
}

async function main(): Promise<void> {
  const databaseUrl = readDatabaseUrl();
  const app = await NestFactory.create(
    AppModule.forRoot({ host: "127.0.0.1", port: 0, databaseUrl, authEnforced: false }, { outboxPoller: false }),
    { logger: ["error"] },
  );
  configureApp(app);
  try {
    await app.listen(0, "127.0.0.1");
    const summary = await seedDemo(fetchClient(`${await app.getUrl()}/api/v1`));
    process.stdout.write(
      `demo: ${String(summary.people)} pessoas (${String(summary.createdPeople)} novas), ` +
        `${String(summary.createdLoans)} situações de contrato criadas, ${String(summary.skippedLoans)} já existiam\n`,
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`db:seed-demo falhou: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
