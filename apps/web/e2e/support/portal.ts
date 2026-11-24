import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { z } from "zod";
import { apiBase } from "./people";
import type { E2ePayment } from "./loans-api";

const run = promisify(execFile);

const accessResponse = z.object({ personId: z.string(), enabled: z.boolean() });

/** CPF de 11 dígitos como o cliente digita: 000.000.000-00. */
export function maskCpf(digits: string): string {
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/** Liga ou desliga o acesso ao portal pela API do ADMIN (PUT /portal-access/{personId}). */
export async function setPortalAccess(api: APIRequestContext, personId: string, enabled: boolean): Promise<void> {
  const response = await api.put(`${apiBase}/portal-access/${personId}`, { data: { enabled } });
  expect(response.status()).toBe(200);
  expect(accessResponse.parse(await response.json())).toEqual({ personId, enabled });
}

/** Confirma um pagamento pendente pela API do ADMIN. */
export async function confirmPayment(api: APIRequestContext, payment: E2ePayment): Promise<void> {
  const response = await api.post(`${apiBase}/payments/${payment.id}/confirm`, {
    headers: { "If-Match": String(payment.version) },
    data: {},
  });
  expect(response.status()).toBe(200);
}

/** O CPF (só dígitos ou mascarado) não pode aparecer no HTML da página nem na URL (E15-F07A A3). */
export async function expectNoCpf(page: Page, digits: string): Promise<void> {
  const html = await page.content();
  const url = decodeURIComponent(page.url());
  for (const form of [digits, maskCpf(digits)]) {
    expect(html).not.toContain(form);
    expect(url).not.toContain(form);
  }
}

const auditScript = `
const { Client } = require("pg");
(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const { rows } = await client.query(
    "select action, actor_type, entity_type from core.audit_log where entity_type = 'portal_access' and entity_id = $1 order by at",
    [process.argv[1]],
  );
  await client.end();
  process.stdout.write(JSON.stringify(rows));
})();
`;

const auditRows = z.array(z.object({ action: z.string(), actor_type: z.string(), entity_type: z.string() }));

/** Ações de auditoria do acesso ao portal da pessoa, em ordem (só leitura no banco do e2e). */
export async function portalAuditActions(personId: string): Promise<string[]> {
  const { stdout } = await run(
    "pnpm",
    ["--filter", "@pilla/api", "exec", "node", "--env-file=../../.env", "-e", auditScript, personId],
    { cwd: process.cwd() },
  );
  const json: unknown = JSON.parse(stdout.slice(stdout.indexOf("[")));
  return auditRows.parse(json).map((row) => row.action);
}
