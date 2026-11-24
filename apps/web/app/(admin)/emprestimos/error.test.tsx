import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoansError from "./error";

describe("emprestimos/error.tsx (DEF-012)", () => {
  it("mostra a mensagem em pt-BR, o código do erro e chama reset em Tentar de novo", () => {
    const reset = vi.fn();
    render(<LoansError error={Object.assign(new Error("API fora do ar"), { digest: "abc123" })} reset={reset} />);
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar os empréstimos");
    expect(screen.getByText("Código: abc123")).toBeTruthy();
    expect(screen.queryByText("API fora do ar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("sem digest não mostra o código", () => {
    render(<LoansError error={new Error("x")} reset={vi.fn()} />);
    expect(screen.queryByText(/Código:/)).toBeNull();
  });
});
