import type { ReactElement } from "react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { endAdminSession } from "@/lib/api/end-session";

async function logout(): Promise<void> {
  "use server";
  await endAdminSession();
  redirect("/login");
}

export function LogoutButton(): ReactElement {
  return (
    <form action={logout}>
      <Button type="submit" variant="outline" size="sm">
        Sair
      </Button>
    </form>
  );
}
