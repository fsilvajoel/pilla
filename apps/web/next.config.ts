import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

// Os pacotes do workspace exportam TypeScript puro (src/index.ts); o Next precisa transpilar.
if (process.env.PILLA_AUTH_ENFORCED?.trim() === "false" && process.env.APP_ENV?.trim() !== "production")
  process.stderr.write("WARN: autenticação DESLIGADA, só desenvolvimento\n");

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR permite um segundo `next dev` no mesmo diretório sem brigar pelo .next.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Next 16 dev bloqueia origens cruzadas de dev: localhost e 127.0.0.1 sempre; outras (LAN) vêm de PILLA_DEV_ORIGINS.
  allowedDevOrigins: [
    ...new Set(
      ["localhost", "127.0.0.1", ...(process.env.PILLA_DEV_ORIGINS ?? "").split(",")]
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    ),
  ],
  transpilePackages: ["@pilla/schemas", "@pilla/finance"],
  poweredByHeader: false,
  headers: () => Promise.resolve([{ source: "/:path*", headers: [...securityHeaders] }]),
};

export default nextConfig;
