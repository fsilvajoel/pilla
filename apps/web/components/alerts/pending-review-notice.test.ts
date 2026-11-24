import { describe, expect, it } from "vitest";
import { pendingReviewTruncationNotice } from "./pending-review-notice";

describe("pendingReviewTruncationNotice (E13-F03C A8, DEC-E13-01 b)", () => {
  it("avisa quando o total passa dos itens mostrados", () => {
    expect(pendingReviewTruncationNotice(201, 200)).toBe("Mostrando os 200 mais antigos de 201");
    expect(pendingReviewTruncationNotice(350, 200)).toBe("Mostrando os 200 mais antigos de 350");
  });

  it("não avisa com total igual aos itens mostrados", () => {
    expect(pendingReviewTruncationNotice(200, 200)).toBeUndefined();
    expect(pendingReviewTruncationNotice(1, 1)).toBeUndefined();
  });

  it("não avisa com total menor que 200 nem sem pendentes", () => {
    expect(pendingReviewTruncationNotice(37, 37)).toBeUndefined();
    expect(pendingReviewTruncationNotice(0, 0)).toBeUndefined();
  });
});
