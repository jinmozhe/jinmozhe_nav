import "server-only";

import { eq } from "drizzle-orm";

import { getDb, siteSettings } from "@/platform/db";

import type { SiteSettingsInput } from "./validators";

export type SiteProfile = Readonly<{
  siteName: string;
  siteTitle: string;
  siteDescription: string;
  siteKeywords: string;
  footerCopyright: string;
  privateNavSlug: string;
  siteLogoKey: string | null;
}>;

const DEFAULT_PROFILE: SiteProfile = {
  siteName: "拾径导航",
  siteTitle: "拾径导航 · 实用网站与在线工具导航",
  siteDescription: "拾径导航汇集实用网站与在线工具，通过分类、标签和名称搜索，快速找到所需资源，让日常上网更省心。",
  siteKeywords: "拾径导航,网址导航,实用网站,在线工具,资源导航",
  footerCopyright: "",
  privateNavSlug: "x",
  siteLogoKey: null,
};

export function readSiteSettings(): SiteProfile {
  try {
    const row = getDb().select().from(siteSettings).where(eq(siteSettings.id, "default")).get();
    if (!row) return DEFAULT_PROFILE;
    return {
      siteName: row.siteName,
      siteTitle: row.siteTitle,
      siteDescription: row.siteDescription,
      siteKeywords: row.siteKeywords,
      footerCopyright: row.footerCopyright,
      privateNavSlug: row.privateNavSlug,
      siteLogoKey: row.siteLogoKey,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveSiteSettingsRecord(input: SiteSettingsInput, siteLogoKey?: string | null): SiteProfile {
  const db = getDb();
  const now = Date.now();
  const existing = db.select().from(siteSettings).where(eq(siteSettings.id, "default")).get();
  const nextLogoKey = siteLogoKey === undefined ? (existing?.siteLogoKey ?? null) : siteLogoKey;

  if (existing) {
    db.update(siteSettings)
      .set({
        siteName: input.siteName,
        siteTitle: input.siteTitle,
        siteDescription: input.siteDescription,
        siteKeywords: input.siteKeywords,
        footerCopyright: input.footerCopyright,
        privateNavSlug: input.privateNavSlug,
        siteLogoKey: nextLogoKey,
        updatedAt: now,
      })
      .where(eq(siteSettings.id, "default"))
      .run();
  } else {
    db.insert(siteSettings)
      .values({
        id: "default",
        siteName: input.siteName,
        siteTitle: input.siteTitle,
        siteDescription: input.siteDescription,
        siteKeywords: input.siteKeywords,
        footerCopyright: input.footerCopyright,
        privateNavSlug: input.privateNavSlug,
        siteLogoKey: nextLogoKey,
        updatedAt: now,
      })
      .run();
  }

  return readSiteSettings();
}

export function savePrivateNavSlugRecord(privateNavSlug: string): SiteProfile {
  const db = getDb();
  const now = Date.now();
  const existing = db.select().from(siteSettings).where(eq(siteSettings.id, "default")).get();

  if (existing) {
    db.update(siteSettings)
      .set({ privateNavSlug, updatedAt: now })
      .where(eq(siteSettings.id, "default"))
      .run();
  } else {
    db.insert(siteSettings)
      .values({
        id: "default",
        siteName: DEFAULT_PROFILE.siteName,
        siteTitle: DEFAULT_PROFILE.siteTitle,
        siteDescription: DEFAULT_PROFILE.siteDescription,
        siteKeywords: DEFAULT_PROFILE.siteKeywords,
        footerCopyright: DEFAULT_PROFILE.footerCopyright,
        privateNavSlug,
        siteLogoKey: null,
        updatedAt: now,
      })
      .run();
  }

  return readSiteSettings();
}
