import { requireAdminPage } from "@/features/auth";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getPublicSiteSettings } from "@/features/settings";
import { getAdminPrivateSites, getAdminPrivateTags } from "@/features/sites";
import { PrivateSitesManager } from "@/features/sites/components/private-sites-manager";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SomanPrivateSitesPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireAdminPage();
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search.trim() : "";
  const selectedTagId = typeof params.tag === "string" ? params.tag.trim() : "";

  const [settings, sites, tags] = await Promise.all([
    getPublicSiteSettings(),
    getAdminPrivateSites(search || undefined, selectedTagId || undefined),
    getAdminPrivateTags(),
  ]);

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <PrivateSitesManager
        sites={sites}
        tags={tags}
        privateNavSlug={settings.privateNavSlug}
        initialSearch={search}
        selectedTagId={selectedTagId}
      />
    </SomanShell>
  );
}
