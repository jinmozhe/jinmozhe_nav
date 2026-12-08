import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getPublicSiteSettings } from "@/features/settings";
import { getPublicPrivateSites } from "@/features/sites";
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

  const sites = getPublicPrivateSites();
  return <XNavigation sites={sites} />;
}
