import type { ReactElement } from "react";
import { PillaLogo } from "@/components/shared/pilla-logo";
import { safeNextPath } from "@/lib/api/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar | pilla" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const params = await searchParams;
  const raw = params.next;
  const next = safeNextPath(typeof raw === "string" ? raw : undefined);
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3">
          <PillaLogo size={64} />
          <h1 className="text-2xl font-semibold">pilla</h1>
        </div>
        <LoginForm next={next} />
      </div>
    </main>
  );
}
