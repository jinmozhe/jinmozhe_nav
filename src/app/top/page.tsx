import type { Metadata } from "next";

import { getPublicCategories } from "@/features/categories";
import { getPublicSiteSettings } from "@/features/settings";
import { getPublicNavigationList } from "@/features/sites";
import { PublicNavigation } from "@/features/sites/components/public-navigation";
import { getPublicTags } from "@/features/tags";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "置顶站点",
  description: "常用站点，一处直达。浏览已置顶的网站与在线工具。",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function TopPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const pageRaw = typeof params.page === "string" ? params.page : "1";
  const page = Math.max(1, Number.parseInt(pageRaw, 10) || 1);

  const profile = getPublicSiteSettings();
  const list = await getPublicNavigationList({ page, pageSize: 24, pinnedOnly: true });
  const categories = getPublicCategories(list.isAuthenticated);
  const tags = getPublicTags();

  return (
    <PublicNavigation
      mode="top"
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
      search=""
    />
  );
}
