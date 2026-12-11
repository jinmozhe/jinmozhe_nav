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
  siteName: "近墨斋",
  siteTitle: "近墨斋 · 近墨者的私藏导航",
  siteDescription:
    "近墨斋（zhai.jinmozhe.com）是近墨者的个人网络书房，汇集常用网站、效率工具与精选资料，支持按分类、标签与名称快速检索。",
  siteKeywords: "近墨斋,近墨者,个人导航,网址导航,常用工具,书签工作台",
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
