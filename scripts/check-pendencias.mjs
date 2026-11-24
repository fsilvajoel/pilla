// Registro de pendências (docs/pendencias): IDs únicos, cada ID do README tem arquivo, cada arquivo está no README,
// status da tabela igual ao do arquivo e links relativos válidos.
// Uso: node scripts/check-pendencias.mjs [docs/pendencias]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ID = /^(DEF-\d{3}|DEC-E\d+-\d{2})$/;
const STATUS = ["aberto", "aguardando-joel", "fechado"];

export function checkPendencias(dir) {
  const problems = [];
  const readme = join(dir, "README.md");
  if (!existsSync(readme)) return { problems: [`${readme} ausente`], items: 0 };
  const rows = [];
  for (const line of readFileSync(readme, "utf8").split("\n")) {
    const cells = line.split(/(?<!\\)\|/).map((c) => c.trim());
    if (cells.length >= 9 && cells[1] !== "ID" && !/^-+$/.test(cells[1])) rows.push(cells.slice(1, -1));
  }
  const seen = new Set();
  for (const [id, tipo, , , status, , , arquivo] of rows) {
    if (!ID.test(id)) problems.push(`README: ID inválido "${id}"`);
    if (seen.has(id)) problems.push(`README: ID duplicado ${id}`);
    seen.add(id);
    if (!["defeito", "decisão"].includes(tipo)) problems.push(`README: ${id} com tipo inválido "${tipo}"`);
    if (!STATUS.includes(status)) problems.push(`README: ${id} com status inválido "${status}"`);
    const file = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(arquivo ?? "");
    if (!file || file[2] !== `${id}.md`) problems.push(`README: ${id} deve apontar para ${id}.md`);
    const path = join(dir, `${id}.md`);
    if (!existsSync(path)) {
      problems.push(`README: ${id} sem arquivo ${id}.md`);
      continue;
    }
    const text = readFileSync(path, "utf8");
    if (!text.startsWith(`# ${id}:`)) problems.push(`${id}.md: o título deve começar com "# ${id}:"`);
    const own = /^\| Status \| (\S+)/m.exec(text)?.[1];
    if (own !== status) problems.push(`${id}.md: status "${own ?? "ausente"}" difere do README ("${status}")`);
  }
  for (const name of readdirSync(dir)) {
    if (name === "README.md" || !name.endsWith(".md")) continue;
    const id = name.slice(0, -3);
    if (!seen.has(id)) problems.push(`${name}: fora do README`);
  }
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".md"))) {
    const text = readFileSync(join(dir, name), "utf8");
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split("#")[0];
      if (!target || /^[a-z]+:/.test(target)) continue;
      if (!existsSync(resolve(dirname(join(dir, name)), target))) problems.push(`${name}: link quebrado ${m[1]}`);
    }
  }
  return { problems, items: rows.length };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) {
  const { problems, items } = checkPendencias(process.argv[2] ?? "docs/pendencias");
  if (problems.length) {
    process.stderr.write(problems.join("\n") + "\n");
    process.exit(1);
  }
  process.stdout.write(`pendências ok: ${String(items)} itens, IDs únicos, arquivos e links conferidos\n`);
}
