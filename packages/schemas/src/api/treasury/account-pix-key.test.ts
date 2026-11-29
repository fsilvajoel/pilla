import { describe, expect, it } from "vitest";
import { accountPixKeyRequest } from "./account-pix-key";

// RF-67 (E18-F06): corpo de PUT /accounts/{id}/pix-key.
describe("accountPixKeyRequest (RF-67)", () => {
  it("accepts a uuid", () => {
    expect(accountPixKeyRequest.safeParse({ pixKeyId: "01936f8e-7b2c-7cde-8f00-000000000009" }).success).toBe(true);
  });

  it("accepts null to unlink", () => {
    expect(accountPixKeyRequest.safeParse({ pixKeyId: null }).success).toBe(true);
  });

  it.each([{}, { pixKeyId: "abc" }, { pixKeyId: "" }, { pixKeyId: null, extra: 1 }])("refuses %j", (body) => {
    expect(accountPixKeyRequest.safeParse(body).success).toBe(false);
  });
});
