import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getPublicSiteSettings } from "@/features/settings";
import { getAuthenticatedPrivateNavigationData } from "@/features/sites";
import { XNavigation } from "@/features/sites/components/x-navigation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "独立导航",
  robots: "noindex, nofollow",
};

export default async function PrivateNavigationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const settings = getPublicSiteSettings();
  const expectedSlug = settings.privateNavSlug.trim().toLowerCase();

  if (!expectedSlug || slug.trim().toLowerCase() !== expectedSlug) {
    notFound();
  }

  // 独立私密导航页仅管理员登录后可访问，未登录统一返回 404 不暴露入口
  const data = await getAuthenticatedPrivateNavigationData();
  if (!data) {
    notFound();
  }

  return <XNavigation sites={data.sites} tags={data.tags} accountsApiBase="/api/soman/private-sites" />;
}
