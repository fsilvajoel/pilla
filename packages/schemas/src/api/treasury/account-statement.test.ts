import { describe, expect, it } from "vitest";
import { accountStatementQuery } from "./account-statement";

// A8 (RFC-004 §2): consulta do extrato; limit chega como texto na URL, padrão 50, de 1 a 200.
describe("accountStatementQuery (A8)", () => {
  const parse = (input: unknown) => accountStatementQuery.safeParse(input);

  it("A8: applies the default limit of 50 to an empty query", () => {
    expect(parse({})).toEqual({ success: true, data: { limit: 50 } });
  });

  it("A8: refuses from after to, pointing at the from field", () => {
    const result = parse({ from: "2027-02-01", to: "2027-01-31" });
    expect(result.success).toBe(false);
    const issue = result.error?.issues[0];
    expect(issue?.path).toEqual(["from"]);
    expect(issue?.message).toBe("from must not be after to");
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
});
