import { readFileSync } from "node:fs";
import { z } from "zod";

const packageManifestSchema = z.object({ version: z.string().min(1) });

// O tsconfig não habilita resolveJsonModule, então lemos o package.json de
// @pilla/api em tempo de execução para não duplicar a versão numa constante.
const manifest = packageManifestSchema.parse(
  JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")),
);

export const APP_VERSION: string = manifest.version;
