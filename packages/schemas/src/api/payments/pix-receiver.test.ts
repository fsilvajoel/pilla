import { describe, expect, it } from "vitest";
import { pixReceiverRequest, pixReceiverResponse } from "./pix-receiver";

// Chave Pix de recebimento do sistema (RF-67, E18-F07, ADR-0020).
const base = {
  type: "RANDOM",
  key: "00000000-0000-4000-8000-000000000001",
  receiverName: "Maria Credora",
  city: "São Paulo",
};

describe("pixReceiverRequest", () => {
  it.each([
    ["CPF", "529.982.247-25", "52998224725"],
    ["CNPJ", "11.222.333/0001-81", "11222333000181"],
    ["PHONE", "(11) 98765-4321", "+5511987654321"],
    ["EMAIL", " pix@example.com ", "pix@example.com"],
    ["RANDOM", "AAAAAAAA-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000001"],
  ])("stores the %s key in its canonical form", (type, key, canonical) => {
    expect(pixReceiverRequest.parse({ ...base, type, key }).key).toBe(canonical);
  });

  it("trims the name and the city and keeps their accents", () => {
    const parsed = pixReceiverRequest.parse({ ...base, receiverName: "  José  ", city: " Águas " });
    expect(parsed).toMatchObject({ receiverName: "José", city: "Águas" });
  });

  it.each([
    ["CPF", "52998224726"],
    ["CNPJ", "123"],
    ["PHONE", "98765-4321"],
    ["EMAIL", "pix"],
    ["RANDOM", "chave"],
  ])("rejects an invalid %s key, pointing at the key field", (type, key) => {
    const result = pixReceiverRequest.safeParse({ ...base, type, key });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["key"]]);
  });

  it("accepts an e-mail key of 77 characters and rejects a longer one, which does not fit a BR Code", () => {
    const email = (size: number): string => `${"a".repeat(60)}@${"b".repeat(size - 65)}.com`;
    expect(email(77)).toHaveLength(77);
    expect(pixReceiverRequest.safeParse({ ...base, type: "EMAIL", key: email(77) }).success).toBe(true);
    const result = pixReceiverRequest.safeParse({ ...base, type: "EMAIL", key: email(78) });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["key"]]);
  });

  it.each([
    ["receiverName", 25],
    ["city", 15],
  ])("limits %s to %d characters (BR Code)", (field, max) => {
    expect(pixReceiverRequest.safeParse({ ...base, [field]: "a".repeat(max) }).success).toBe(true);
    const result = pixReceiverRequest.safeParse({ ...base, [field]: "a".repeat(max + 1) });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });

  it.each(["receiverName", "city"])("requires a letter or digit in %s once the accents are removed", (field) => {
    for (const value of ["", "   ", "---", "漢字"]) {
      expect(pixReceiverRequest.safeParse({ ...base, [field]: value }).success).toBe(false);
    }
    expect(pixReceiverRequest.safeParse({ ...base, [field]: "É" }).success).toBe(true);
  });

  it("rejects an unknown field", () => {
    expect(pixReceiverRequest.safeParse({ ...base, personId: base.key }).success).toBe(false);
  });
});

describe("pixReceiverResponse", () => {
  it("accepts no receiver at version 0 and a stored receiver", () => {
    expect(pixReceiverResponse.safeParse({ receiver: null, version: 0 }).success).toBe(true);
    expect(pixReceiverResponse.safeParse({ receiver: base, version: 3 }).success).toBe(true);
  });

  it("rejects a negative version", () => {
    expect(pixReceiverResponse.safeParse({ receiver: null, version: -1 }).success).toBe(false);
  });
});
