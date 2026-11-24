import { describe, expect, it } from "vitest";
import { accountStatementQuery } from "./account-statement";

type ParseResult = { success: boolean };
type SchemaLike = { safeParse(input: unknown): ParseResult };

// Carrega o schema na hora do teste: enquanto ele não existe, cada caso falha com a causa certa (RN-T01).
async function loadSchema(file: string, name: string): Promise<SchemaLike> {
  const mod = (await import(/* @vite-ignore */ file)) as Record<string, unknown>;
  const schema = mod[name] as SchemaLike | undefined;
  if (schema === undefined) throw new Error(`${name} is not exported by ${file}`);
  return schema;
}

const without = (obj: Record<string, unknown>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([name]) => name !== key));

// RF-31, ADR-0004: todos os valores em centavos inteiros com sinal; saldo sempre derivado (ADR-0005).
const item = {
  id: "01936f8e-7b2c-7cde-8f00-000000000001",
  accountId: "01936f8e-7b2c-7cde-8f00-000000000002",
  type: "CAPITAL_IN",
  component: null,
  amountCents: 1000000,
  entryDate: "2027-01-02",
  justification: "aporte inicial",
  sourceType: null,
  sourceId: null,
  createdAt: "2027-01-02T12:00:00-03:00",
  balanceAfterCents: 1000000,
};
const statement = {
  accountId: "01936f8e-7b2c-7cde-8f00-000000000002",
  from: "2027-01-01",
  to: "2027-01-31",
  openingBalanceCents: 0,
  closingBalanceCents: 1000000,
  items: [item],
  nextCursor: null,
};

describe("accountStatementResponse (RF-31, A9)", () => {
  const parse = async (input: unknown): Promise<ParseResult> =>
    (await loadSchema("./account-statement", "accountStatementResponse")).safeParse(input);

  it("accepts a statement with items", async () => {
    expect((await parse(statement)).success).toBe(true);
  });

  it("accepts null from, to and nextCursor, and an empty period", async () => {
    const empty = { ...statement, from: null, to: null, items: [], closingBalanceCents: 0 };
    expect((await parse(empty)).success).toBe(true);
  });

  it("accepts a cursor string", async () => {
    expect((await parse({ ...statement, nextCursor: "opaque-cursor" })).success).toBe(true);
  });

  it("accepts negative signed balances and amounts", async () => {
    const negative = {
      ...statement,
      openingBalanceCents: -500,
      closingBalanceCents: -3000,
      items: [{ ...item, type: "CAPITAL_OUT", amountCents: -2500, balanceAfterCents: -3000 }],
    };
    expect((await parse(negative)).success).toBe(true);
  });

  it.each(["openingBalanceCents", "closingBalanceCents"])("refuses a float %s", async (key) => {
    expect((await parse({ ...statement, [key]: 10.5 })).success).toBe(false);
  });

  it.each(["openingBalanceCents", "closingBalanceCents", "items"])("refuses a missing %s", async (key) => {
    expect((await parse(without(statement, key))).success).toBe(false);
  });

  it("refuses a float amountCents in an item", async () => {
    expect((await parse({ ...statement, items: [{ ...item, amountCents: 10.5 }] })).success).toBe(false);
  });

  it("refuses a float balanceAfterCents in an item", async () => {
    expect((await parse({ ...statement, items: [{ ...item, balanceAfterCents: 10.5 }] })).success).toBe(false);
  });

  it("refuses an item without balanceAfterCents", async () => {
    expect((await parse({ ...statement, items: [without(item, "balanceAfterCents")] })).success).toBe(false);
  });

  it("refuses an unknown key in the statement", async () => {
    expect((await parse({ ...statement, extra: 1 })).success).toBe(false);
  });

  it("refuses an unknown key in an item", async () => {
    expect((await parse({ ...statement, items: [{ ...item, extra: 1 }] })).success).toBe(false);
  });
});

// A8 (RFC-004 §2): consulta do extrato; limit chega como texto na URL, padrão 50, de 1 a 200.
describe("accountStatementQuery (A8)", () => {
  const parse = (input: unknown) => accountStatementQuery.safeParse(input);

  it("A8: applies the default limit of 50 to an empty query", () => {
    expect(parse({})).toEqual({ success: true, data: { limit: 50 } });
  });

  it("A8: accepts the period, a text limit converted to number and a cursor", () => {
    const result = parse({ from: "2027-01-01", to: "2027-01-31", limit: "20", cursor: "abc" });
    expect(result).toEqual({
      success: true,
      data: { from: "2027-01-01", to: "2027-01-31", limit: 20, cursor: "abc" },
    });
  });

  it("A8: accepts from equal to to, and only one of them", () => {
    expect(parse({ from: "2027-01-10", to: "2027-01-10" }).success).toBe(true);
    expect(parse({ from: "2027-01-10" }).success).toBe(true);
    expect(parse({ to: "2027-01-10" }).success).toBe(true);
  });

  it("A8: refuses from after to, pointing at the from field", () => {
    const result = parse({ from: "2027-02-01", to: "2027-01-31" });
    expect(result.success).toBe(false);
    const issue = result.error?.issues[0];
    expect(issue?.path).toEqual(["from"]);
    expect(issue?.message).toBe("from must not be after to");
  });

  it("A8: refuses invalid dates", () => {
    expect(parse({ from: "2027-13-01" }).success).toBe(false);
    expect(parse({ to: "01/02/2027" }).success).toBe(false);
  });

  it("A8: accepts the limit borders 1 and 200", () => {
    expect(parse({ limit: "1" })).toEqual({ success: true, data: { limit: 1 } });
    expect(parse({ limit: "200" })).toEqual({ success: true, data: { limit: 200 } });
  });

  it("A8: refuses limits outside 1..200 and non numeric text", () => {
    for (const limit of ["0", "201", "", "x", "-1", "1.5", "1e2", "1000"]) {
      expect(parse({ limit }).success, `limit ${limit}`).toBe(false);
    }
  });

  it("A8: refuses an empty or oversized cursor", () => {
    expect(parse({ cursor: "" }).success).toBe(false);
    expect(parse({ cursor: "a".repeat(101) }).success).toBe(false);
    expect(parse({ cursor: "a".repeat(100) }).success).toBe(true);
  });

  it("A8: refuses an unknown key", () => {
    expect(parse({ order: "desc" }).success).toBe(false);
  });
});
