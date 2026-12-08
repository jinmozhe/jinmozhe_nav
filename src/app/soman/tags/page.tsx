import { requireAdminPage } from "@/features/auth";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getPublicSiteSettings } from "@/features/settings";
import { getAdminTags } from "@/features/tags";
import { TagsManager } from "@/features/tags/components/tags-manager";

export const dynamic = "force-dynamic";

export default async function SomanTagsPage() {
  const session = await requireAdminPage();
  const [settings, tags] = await Promise.all([getPublicSiteSettings(), getAdminTags()]);

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <TagsManager tags={tags} />
    </SomanShell>
  );
}
