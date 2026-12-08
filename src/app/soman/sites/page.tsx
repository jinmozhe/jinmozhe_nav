import { requireAdminPage } from "@/features/auth";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getAdminCategories } from "@/features/categories";
import { getPublicSiteSettings } from "@/features/settings";
import { getAdminSitesList } from "@/features/sites";
import { SitesManager } from "@/features/sites/components/sites-manager";
import { getAdminTags } from "@/features/tags";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function pick(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

export default async function SomanSitesPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireAdminPage();
  const params = await searchParams;
  const search = pick(params.search);
  const categoryId = pick(params.category);
  const tagId = pick(params.tag);
  const statusRaw = pick(params.status);
  const status =
    statusRaw === "published" || statusRaw === "draft" || statusRaw === "pinned" ? statusRaw : undefined;
  const page = Math.max(1, Number.parseInt(pick(params.page) || "1", 10) || 1);

  const [settings, categories, tags, list] = await Promise.all([
    getPublicSiteSettings(),
    getAdminCategories(),
    getAdminTags(),
    getAdminSitesList({
      page,
      pageSize: 20,
      ...(search ? { search } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(tagId ? { tagId } : {}),
      ...(status ? { status } : {}),
      deleted: false,
    }),
  ]);

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <SitesManager
        items={list.items}
        total={list.total}
        page={page}
        pageSize={20}
        search={search}
        selectedCategoryId={categoryId}
        selectedTagId={tagId}
        selectedStatus={status ?? ""}
        categories={categories}
        tags={tags}
      />
    </SomanShell>
  );
}
