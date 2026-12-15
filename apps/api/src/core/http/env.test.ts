import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { readApiEnv } from "./env";

const read = (env: Record<string, string | undefined>): ReturnType<typeof readApiEnv> => readApiEnv(env);

const databaseUrl = "postgres://u:p@127.0.0.1:5432/pilla";
const portInvalid = "PILLA_API_PORT inválida: informe um inteiro de 1024 a 65535.";
const portMissing = "PILLA_API_PORT ausente: informe um inteiro de 1024 a 65535.";
const urlInvalid = "DATABASE_URL inválida: informe postgres://usuario:senha@host:porta/banco.";
const urlMissing = "DATABASE_URL ausente: informe postgres://usuario:senha@host:porta/banco.";

describe("readApiEnv: PILLA_API_PORT", () => {
  it("C1: lê a porta e fixa o host em 127.0.0.1", () => {
    expect(read({ PILLA_API_PORT: "3000", DATABASE_URL: databaseUrl })).toEqual({
      host: "127.0.0.1",
      port: 3000,
      databaseUrl,
      authEnforced: true,
    });
  });

  it.each(["1024", "65535"])("C1: aceita o limite %s", (port) => {
    expect(read({ PILLA_API_PORT: port, DATABASE_URL: databaseUrl }).port).toBe(Number.parseInt(port, 10));
  });

  it.each(["1023", "65536", "0", "-1", " 3000 ", "3000.0", "3e3", "+3000", "abc", "99999999999999999999"])(
    "C2: rejeita %j",
    (port) => {
      expect(() => read({ PILLA_API_PORT: port, DATABASE_URL: databaseUrl })).toThrow(portInvalid);
    },
  );

  it.each([undefined, "", "   "])("C3: rejeita porta ausente (%j)", (port) => {
    expect(() => read({ PILLA_API_PORT: port, DATABASE_URL: databaseUrl })).toThrow(portMissing);
  });

  it("C4: aceita todo inteiro da faixa e rejeita os de fora", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1024, max: 65535 }), (n) => {
        expect(read({ PILLA_API_PORT: String(n), DATABASE_URL: databaseUrl }).port).toBe(n);
      }),
    );
    fc.assert(
      fc.property(fc.oneof(fc.integer({ min: 0, max: 1023 }), fc.integer({ min: 65536, max: 10_000_000 })), (n) => {
        expect(() => read({ PILLA_API_PORT: String(n), DATABASE_URL: databaseUrl })).toThrow(portInvalid);
      }),
    );
  });
});

describe("readApiEnv: PILLA_API_HOST", () => {
  const base = { PILLA_API_PORT: "3000", DATABASE_URL: databaseUrl };

  it("aceita 0.0.0.0 (container)", () => {
    expect(read({ ...base, PILLA_API_HOST: "0.0.0.0" }).host).toBe("0.0.0.0");
  });

  it.each([undefined, "", "127.0.0.1"])("fica em loopback com %j", (host) => {
    expect(read({ ...base, PILLA_API_HOST: host }).host).toBe("127.0.0.1");
  });

  it.each(["localhost", "10.0.0.1", " 0.0.0.0 "])("rejeita %j", (host) => {
    expect(() => read({ ...base, PILLA_API_HOST: host })).toThrow("PILLA_API_HOST inválida");
  });
});

describe("readApiEnv: DATABASE_URL", () => {
  it.each([databaseUrl, "postgresql://u:p@db:5432/pilla"])("C5: aceita e devolve %s igual", (url) => {
    expect(read({ PILLA_API_PORT: "3000", DATABASE_URL: url }).databaseUrl).toBe(url);
  });

  it("C5: preserva a query string de SSL da URL de banco gerenciado, sem alterá-la", () => {
    const url = "postgresql://postgres.exemplo:senha%40x@db.exemplo.invalid:5432/postgres?sslmode=require";
    expect(read({ PILLA_API_PORT: "3000", DATABASE_URL: url }).databaseUrl).toBe(url);
  });

  it.each([
    "localhost:5432",
    "mysql://u:p@h:3306/db",
    "postgres://u:p@h:abc/db",
    "postgres://u:p@h:5432",
    "postgres://u:p@:5432/db",
    " postgres://u:p@h:5432/db ",
  ])("C6: rejeita %j", (url) => {
    expect(() => read({ PILLA_API_PORT: "3000", DATABASE_URL: url })).toThrow(urlInvalid);
  });

  it.each([undefined, "", "   "])("C6: rejeita URL ausente (%j)", (url) => {
    expect(() => read({ PILLA_API_PORT: "3000", DATABASE_URL: url })).toThrow(urlMissing);
  });

  it("C7: nunca põe a senha na mensagem de erro", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9_-]{8,24}$/), (senha) => {
        const url = `postgres://u:${senha}@h:abc/db`;
        expect(() => read({ PILLA_API_PORT: "3000", DATABASE_URL: url })).toThrow(urlInvalid);
        try {
          read({ PILLA_API_PORT: "3000", DATABASE_URL: url });
        } catch (error: unknown) {
          expect(error instanceof Error ? error.message : "").not.toContain(senha);
        }
      }),
    );
  });
});

describe("readApiEnv: PILLA_AUTH_ENFORCED em produção", () => {
  const base = { PILLA_API_PORT: "3000", DATABASE_URL: databaseUrl, PILLA_AUTH_ENFORCED: "false" };

  it.each(["production", " production "])("recusa false com APP_ENV=%j", (appEnv) => {
    expect(() => read({ ...base, APP_ENV: appEnv })).toThrow("PILLA_AUTH_ENFORCED inválida");
  });

  it.each([undefined, "development", "test"])("aceita false com APP_ENV=%j", (appEnv) => {
    expect(read({ ...base, APP_ENV: appEnv }).authEnforced).toBe(false);
  });

  it("sobe com a exigência ligada em produção", () => {
    expect(read({ ...base, PILLA_AUTH_ENFORCED: "true", APP_ENV: "production" }).authEnforced).toBe(true);
  });
});
