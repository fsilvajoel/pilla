import { expect, test } from "@playwright/test";

// Fumaça: o Next sobe e o painel inicial (E17-F04) renderiza no navegador, com a saudação e o item Início no menu.
test("home page renders the admin dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /^(Bom dia|Boa tarde|Boa noite)/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Início", exact: true })).toHaveAttribute("aria-current", "page");
});
