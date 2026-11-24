import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkPendencias } from "./check-pendencias.mjs";

const HEAD =
  "| ID | Tipo | Épico/Feature | Título | Status | Decide | Padrão sugerido | Arquivo |\n|---|---|---|---|---|---|---|---|\n";
const row = (id, status = "aberto", link = `[${id}.md](${id}.md)`) =>
  `| ${id} | defeito | E1 | t | ${status} | x | y | ${link} |\n`;
const item = (id, status = "aberto", extra = "") =>
  `# ${id}: t\n\n| Campo | Valor |\n|---|---|\n| Status | ${status} |\n${extra}`;
function dir(readme, files) {
  const d = mkdtempSync(join(tmpdir(), "check-pend-"));
  writeFileSync(join(d, "README.md"), HEAD + readme);
  for (const [n, t] of Object.entries(files)) writeFileSync(join(d, n), t);
  return d;
}
const run = (d) => checkPendencias(d).problems;

test("registro consistente passa", () => {
  assert.deepEqual(run(dir(row("DEF-001"), { "DEF-001.md": item("DEF-001") })), []);
});
test("ID duplicado, sem arquivo e arquivo fora do README", () => {
  const p = run(dir(row("DEF-001") + row("DEF-001"), { "DEF-001.md": item("DEF-001"), "DEF-002.md": item("DEF-002") }));
  assert.ok(p.some((m) => m.includes("duplicado")));
  assert.ok(p.some((m) => m.includes("DEF-002.md: fora do README")));
  assert.ok(run(dir(row("DEF-003"), {})).some((m) => m.includes("sem arquivo")));
});
test("status divergente e inválido", () => {
  assert.ok(run(dir(row("DEF-001", "fechado"), { "DEF-001.md": item("DEF-001") })).some((m) => m.includes("difere")));
  assert.ok(
    run(dir(row("DEF-001", "feito"), { "DEF-001.md": item("DEF-001", "feito") })).some((m) =>
      m.includes("status inválido"),
    ),
  );
});
test("ID mal formado e link quebrado", () => {
  assert.ok(run(dir(row("D1"), { "D1.md": item("D1") })).some((m) => m.includes("ID inválido")));
  assert.ok(
    run(dir(row("DEC-E9-01"), { "DEC-E9-01.md": item("DEC-E9-01", "aberto", "[x](nao-existe.md)\n") })).some((m) =>
      m.includes("link quebrado"),
    ),
  );
});
