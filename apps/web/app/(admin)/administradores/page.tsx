import { adminUserListQuery } from "@pilla/schemas";
import type { ReactElement } from "react";
import { AdministratorsSearch } from "@/components/administrators/administrators-search";
import { AdministratorsTable } from "@/components/administrators/administrators-table";
import { CreateAdminUserDialog } from "@/components/administrators/create-admin-user-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { listAdminUsers } from "@/lib/api/admin-users";

/** Gerenciamento de administradores (RF-80 a RF-83). */
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ search?: string; active?: string }>;

export default async function AdministratorsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<ReactElement> {
  const params = await searchParams;
  const search = params.search?.trim() ?? "";
  const active = adminUserListQuery.shape.active.safeParse(params.active).data;
  const { items } = await listAdminUsers({
    ...(search === "" ? {} : { search }),
    ...(active === undefined ? {} : { active }),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Administradores"
        description="Liste, crie, edite, redefina senha, ative e desative contas de administrador."
        actions={<CreateAdminUserDialog />}
      />
      <AdministratorsSearch search={search} active={active ?? ""} />
      <AdministratorsTable items={items} />
    </div>
  );
}
