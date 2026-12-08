import { requireAdminPage } from "@/features/auth";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getPublicSiteSettings } from "@/features/settings";
import { getAdminSitesList } from "@/features/sites";
import { TrashManager } from "@/features/sites/components/trash-manager";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SomanTrashPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireAdminPage();
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search.trim() : "";
  const pageRaw = typeof params.page === "string" ? params.page : "1";
  const page = Math.max(1, Number.parseInt(pageRaw, 10) || 1);

  const [settings, list] = await Promise.all([
    getPublicSiteSettings(),
    getAdminSitesList({
      page,
      pageSize: 20,
      ...(search ? { search } : {}),
      deleted: true,
    }),
  ]);

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <TrashManager items={list.items} total={list.total} page={page} pageSize={20} search={search} />
    </SomanShell>
  );
}
