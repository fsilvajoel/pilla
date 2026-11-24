import { NextResponse } from "next/server";
import { PORTAL_COOKIE } from "@/lib/api/portal";

export const dynamic = "force-dynamic";

/** Destino da sessão vencida (401 da API): apaga o cookie velho, senão o cabeçalho ainda mostraria o "Sair". */
export function GET(): NextResponse {
  // Location relativo: atrás de proxy, o host de `request.url` seria o interno.
  const res = new NextResponse(null, { status: 307, headers: { location: "/portal?sessao=vencida" } });
  res.cookies.delete({ name: PORTAL_COOKIE, path: "/portal" });
  return res;
}
