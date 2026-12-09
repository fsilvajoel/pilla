import { createPersonRequest, cpfSchema } from "@pilla/schemas";
import { describe, expect, it } from "vitest";
import { coringaCpfFrom, coringaEmail, freeCoringaCpf, randomCoringaCpf } from "./coringa";

describe("coringa (caminho B)", () => {
  it("sorteia CPFs com dígitos verificadores válidos e nunca sequência repetida", () => {
    for (let i = 0; i < 500; i++) {
      const cpf = randomCoringaCpf();
      expect(cpfSchema.safeParse(cpf).success).toBe(true);
      expect(/^(\d)\1{10}$/.test(cpf)).toBe(false);
    }
  });

  it("recusa sequência repetida sorteada e segue até um CPF válido", () => {
    // 9 zeros = base repetida (recusada); a sequência seguinte (1..9) passa.
    const draws = [...Array.from({ length: 9 }, () => 0), ...Array.from({ length: 9 }, (_, i) => i + 1)];
    const cpf = coringaCpfFrom(() => draws.shift() ?? 0);
    expect(cpfSchema.safeParse(cpf).success).toBe(true);
    expect(cpf.startsWith("123456789")).toBe(true);
  });

  // Sorteio que cicla 1..9: base nunca repetida, então sempre aceita.
  const cycle = (): (() => number) => {
    let i = 0;
    return () => (i++ % 9) + 1;
  };

  it("freeCoringaCpf devolve o primeiro sorteado livre e desiste após as tentativas", async () => {
    const free = await freeCoringaCpf(() => Promise.resolve(false), cycle());
    expect(cpfSchema.safeParse(free).success).toBe(true);

    let calls = 0;
    const second = await freeCoringaCpf(() => Promise.resolve(++calls === 1), cycle());
    expect(second).toBe(free);
    expect(calls).toBe(2);

    await expect(freeCoringaCpf(() => Promise.resolve(true), cycle(), 3)).rejects.toThrow("CPF coringa livre");
  });

  it("e-mail coringa é aceito pelo schema de criação e segue o id da pessoa", () => {
    const id = "0196f0a0-0000-7000-8000-000000000001";
    const email = coringaEmail(id);
    expect(email).toBe(`sem-email-${id}@pilla.invalid`);
    expect(createPersonRequest.safeParse({ fullName: "Ana", phone: "+5511987654321", email }).success).toBe(true);
  });
});
