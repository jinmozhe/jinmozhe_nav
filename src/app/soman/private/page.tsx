import { requireAdminPage } from "@/features/auth";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getPublicSiteSettings } from "@/features/settings";
import { getAdminPrivateSites } from "@/features/sites";
import { PrivateSitesManager } from "@/features/sites/components/private-sites-manager";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SomanPrivateSitesPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireAdminPage();
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search.trim() : "";

  const [settings, sites] = await Promise.all([
    getPublicSiteSettings(),
    getAdminPrivateSites(search || undefined),
  ]);

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <PrivateSitesManager
        sites={sites}
        privateNavSlug={settings.privateNavSlug}
        initialSearch={search}
      />
    </SomanShell>
  );
}
