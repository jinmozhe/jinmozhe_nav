import "server-only";

import { requireAdminSession } from "@/features/auth";
import { processLogoUpload, removeLogoFiles } from "@/platform/storage";
import { AppError } from "@/shared/kernel";

import { readSiteSettings, savePrivateNavSlugRecord, saveSiteSettingsRecord, type SiteProfile } from "./repository";
import { privateNavSlugSchema, siteSettingsInputSchema } from "./validators";

export type { SiteProfile };

export function getPublicSiteSettings(): SiteProfile {
  return readSiteSettings();
}

export async function updateSiteSettings(rawInput: unknown, logoFile?: File | null, removeLogo = false): Promise<SiteProfile> {
  await requireAdminSession();
  const parsed = siteSettingsInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "站点设置输入有误", 400);
  }

  const current = readSiteSettings();
  let nextLogoKey: string | null | undefined = undefined;
  let uploadedNewKey: string | null = null;

  if (logoFile && logoFile.size > 0) {
    uploadedNewKey = await processLogoUpload(logoFile);
    nextLogoKey = uploadedNewKey;
  } else if (removeLogo) {
    nextLogoKey = null;
  }

  try {
    const saved = saveSiteSettingsRecord(parsed.data, nextLogoKey);
    if ((uploadedNewKey || removeLogo) && current.siteLogoKey && current.siteLogoKey !== saved.siteLogoKey) {
      removeLogoFiles(current.siteLogoKey);
    }
    return saved;
  } catch (error) {
    if (uploadedNewKey) {
      removeLogoFiles(uploadedNewKey);
    }
    throw error;
  }
}

export async function updatePrivateNavSlug(rawSlug: unknown): Promise<SiteProfile> {
  await requireAdminSession();
  const parsed = privateNavSlugSchema.safeParse(rawSlug);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "独立页路径格式有误", 400);
  }
  return savePrivateNavSlugRecord(parsed.data);
}
