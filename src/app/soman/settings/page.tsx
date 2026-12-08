import { getAdminSessionsOverview, requireAdminPage } from "@/features/auth";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getPublicSiteSettings } from "@/features/settings";
import { SettingsManager } from "@/features/settings/components/settings-manager";

export const dynamic = "force-dynamic";

export default async function SomanSettingsPage() {
  const session = await requireAdminPage();
  const [settings, sessions] = await Promise.all([
    getPublicSiteSettings(),
    getAdminSessionsOverview(),
  ]);

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <SettingsManager profile={settings} sessions={sessions} />
    </SomanShell>
  );
}
