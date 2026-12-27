import { createServer } from "node:net";
import { type INestApplication } from "@nestjs/common";
import { healthResponseSchema } from "@pilla/schemas";
import { afterEach, describe, expect, it } from "vitest";
import { bootstrap } from "./main";

const databaseUrl = "postgres://u:p@127.0.0.1:1/pilla";
let app: INestApplication | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      resolve();
    }),
  );
  const address = server.address();
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
  if (address === null || typeof address === "string") throw new Error("sem porta");
  return address.port;
}

describe("bootstrap", () => {
  it("C26: escuta em 127.0.0.1 na porta pedida com o prefixo /api/v1", async () => {
    const port = await freePort();
    app = await bootstrap({
      PILLA_API_PORT: String(port),
      DATABASE_URL: databaseUrl,
    });
    expect(await app.getUrl()).toBe(`http://127.0.0.1:${String(port)}`);
    const res = await fetch(`http://127.0.0.1:${String(port)}/api/v1/health`);
    expect(res.status).toBe(200);
    expect(healthResponseSchema.safeParse(await res.json()).success).toBe(true);
  });
});
