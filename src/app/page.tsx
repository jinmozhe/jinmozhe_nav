import { getPublicCategories } from "@/features/categories";
import { getPublicSiteSettings } from "@/features/settings";
import { getPublicNavigationHome, getPublicNavigationList } from "@/features/sites";
import { PublicNavigation } from "@/features/sites/components/public-navigation";
import { getPublicTags } from "@/features/tags";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function pickString(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const search = pickString(params.search).trim();
  const categoryId = pickString(params.category).trim() || undefined;
  const tagId = pickString(params.tag).trim() || undefined;
  const page = Math.max(1, Number.parseInt(pickString(params.page) || "1", 10) || 1);

  const isHome = !search && !categoryId && !tagId;
  const profile = getPublicSiteSettings();
  const tags = getPublicTags();

  if (isHome) {
    const home = await getPublicNavigationHome();
    const categories = getPublicCategories(home.isAuthenticated);
    return (
      <PublicNavigation
        mode="home"
        profile={profile}
        isAuthenticated={home.isAuthenticated}
        {...(home.isAuthenticated
          ? { adminConsolePath: "/soman", accountsApiBase: "/api/soman/sites" }
          : {})}
        categories={categories}
        tags={tags}
        groups={home.groups}
        page={1}
        pageSize={24}
        search=""
      />
    );
  }

  const list = await getPublicNavigationList({
    page,
    pageSize: 24,
    ...(search ? { search } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(tagId ? { tagId } : {}),
  });
  const categories = getPublicCategories(list.isAuthenticated);

  return (
    <PublicNavigation
      mode="list"
      profile={profile}
      isAuthenticated={list.isAuthenticated}
      {...(list.isAuthenticated
        ? { adminConsolePath: "/soman", accountsApiBase: "/api/soman/sites" }
        : {})}
      categories={categories}
      tags={tags}
      items={list.items}
      total={list.total}
      page={page}
      pageSize={24}
      search={search}
      {...(categoryId ? { selectedCategoryId: categoryId } : {})}
      {...(tagId ? { selectedTagId: tagId } : {})}
      {...(list.categoryTotal !== undefined ? { categoryTotal: list.categoryTotal } : {})}
      crossTags={list.crossTags}
      crossCategories={list.crossCategories}
    />
  );
}
