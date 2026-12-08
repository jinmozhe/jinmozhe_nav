import { requireAdminPage } from "@/features/auth";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getAdminCategories } from "@/features/categories";
import { CategoriesManager } from "@/features/categories/components/categories-manager";
import { getPublicSiteSettings } from "@/features/settings";

export const dynamic = "force-dynamic";

export default async function SomanCategoriesPage() {
  const session = await requireAdminPage();
  const [settings, categories] = await Promise.all([getPublicSiteSettings(), getAdminCategories()]);

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <CategoriesManager categories={categories} />
    </SomanShell>
  );
}
