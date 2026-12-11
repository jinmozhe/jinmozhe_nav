import "server-only";

import { getAdminSession, requireAdminSession } from "@/features/auth";
import { processLogoUpload, removeLogoFiles } from "@/platform/storage";
import { AppError } from "@/shared/kernel";

import { fetchSiteMetadata, type FetchedSiteMetadata } from "./metadata";
import {
  canAccessLogoKey,
  countVisibleSitesInCategory,
  deleteSiteAccountRecord,
  findVisibleSiteById,
  getDashboardStats,
  isLogoKeyReferenced,
  listAdminSites,
  listCrossCategoriesForTag,
  listCrossTagsForCategory,
  listPublicSiteGroups,
  listPublicSites,
  listSiteAccountsRecord,
  purgeSitesRecord,
  restoreSitesRecord,
  saveSiteAccountRecord,
  saveSiteRecord,
  setSiteBooleanField,
  softDeleteSitesRecord,
  toggleSiteAccountActiveRecord,
  type AdminSiteItem,
  type CategorySummary,
  type CrossTagSummary,
  type PublicSiteItem,
  type SiteAccountRecord,
  type SiteGroupPreview,
  type TagSummary,
} from "./repository";
import { siteAccountInputSchema, siteInputSchema } from "./validators";
import {
  deletePrivateSiteAccountRecord,
  deletePrivateSiteRecord,
  deletePrivateTagRecord,
  importPrivateSitesRecord,
  listAdminPrivateSitesRecord,
  listAdminPrivateTagsRecord,
  listPrivateSiteAccountsRecord,
  listPublicPrivateSitesRecord,
  listPublicPrivateTagsRecord,
  parseXSites,
  privateSiteInputSchema,
  privateTagInputSchema,
  savePrivateSiteAccountRecord,
  savePrivateSiteRecordWithLogo,
  savePrivateTagRecord,
  togglePrivateSiteAccountActiveRecord,
  togglePrivateSiteActiveRecord,
  togglePrivateTagActiveRecord,
  type PrivateSiteAccountRecord,
  type PrivateSiteRecord,
  type PrivateTagRecord,
  type PrivateTagSummary,
  type XSite,
} from "./x-sites";

export type {
  AdminSiteItem,
  CategorySummary,
  CrossTagSummary,
  FetchedSiteMetadata,
  PrivateSiteAccountRecord,
  PrivateSiteRecord,
  PrivateTagRecord,
  PrivateTagSummary,
  PublicSiteItem,
  SiteAccountRecord,
  SiteGroupPreview,
  TagSummary,
  XSite,
};

export async function getPublicNavigationHome(): Promise<{
  isAuthenticated: boolean;
  groups: SiteGroupPreview[];
}> {
  const session = await getAdminSession();
  const isAuthenticated = Boolean(session);
  return {
    isAuthenticated,
    groups: listPublicSiteGroups(isAuthenticated),
  };
}

export async function getPublicNavigationList(params: {
  page: number;
  pageSize?: number;
  search?: string;
  categoryId?: string;
  tagId?: string;
  pinnedOnly?: boolean;
}) {
  const session = await getAdminSession();
  const isAuthenticated = Boolean(session);
  const { items, total } = listPublicSites({
    isAuthenticated,
    page: Math.max(1, params.page),
    pageSize: params.pageSize ?? 24,
    ...(params.search !== undefined ? { search: params.search } : {}),
    ...(params.categoryId !== undefined ? { categoryId: params.categoryId } : {}),
    ...(params.tagId !== undefined ? { tagId: params.tagId } : {}),
    ...(params.pinnedOnly !== undefined ? { pinnedOnly: params.pinnedOnly } : {}),
  });

  const crossTags =
    !params.search?.trim() && params.categoryId
      ? listCrossTagsForCategory(params.categoryId, isAuthenticated)
      : [];
  const categoryTotal =
    !params.search?.trim() && !params.pinnedOnly && params.categoryId
      ? params.tagId
        ? countVisibleSitesInCategory(params.categoryId, isAuthenticated)
        : total
      : undefined;
  const crossCategories =
    !params.search?.trim() && !params.categoryId && params.tagId
      ? listCrossCategoriesForTag(params.tagId, isAuthenticated)
      : [];

  return {
    isAuthenticated,
    items,
    total,
    categoryTotal,
    crossTags,
    crossCategories,
  };
}

export async function getPublicSiteDetail(siteId: string): Promise<{
  site: PublicSiteItem;
  accounts: SiteAccountRecord[];
}> {
  const session = await getAdminSession();
  const isAuthenticated = Boolean(session);
  const site = findVisibleSiteById(siteId, isAuthenticated);
  if (!site) {
    throw new AppError("NOT_FOUND", "站点不存在或无权访问", 404);
  }
  const accounts = isAuthenticated ? listSiteAccountsRecord(siteId) : [];
  return { site, accounts };
}

export async function verifyLogoReadable(logoKey: string): Promise<boolean> {
  const session = await getAdminSession();
  return canAccessLogoKey(logoKey, Boolean(session));
}

export async function getAdminSitesList(params: {
  page: number;
  pageSize?: number;
  search?: string;
  categoryId?: string;
  tagId?: string;
  status?: "published" | "draft" | "pinned";
  deleted?: boolean;
}) {
  await requireAdminSession();
  return listAdminSites({
    page: Math.max(1, params.page),
    pageSize: params.pageSize ?? 20,
    ...(params.search !== undefined ? { search: params.search } : {}),
    ...(params.categoryId !== undefined ? { categoryId: params.categoryId } : {}),
    ...(params.tagId !== undefined ? { tagId: params.tagId } : {}),
    ...(params.status !== undefined ? { status: params.status } : {}),
    deleted: Boolean(params.deleted),
  });
}

export async function getAdminOverview() {
  await requireAdminSession();
  return getDashboardStats();
}

export async function saveAdminSite(
  rawInput: unknown,
  options?: { id?: string; logoFile?: File | null; removeLogo?: boolean },
): Promise<string> {
  await requireAdminSession();
  const parsed = siteInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "站点输入有误", 400);
  }

  let nextLogoKey = parsed.data.logoKey;
  let uploadedKey: string | null = null;
  if (options?.logoFile && options.logoFile.size > 0) {
    uploadedKey = await processLogoUpload(options.logoFile);
    nextLogoKey = uploadedKey;
  } else if (options?.removeLogo) {
    nextLogoKey = null;
  }

  try {
    const { siteId, oldLogoKeyToClean } = saveSiteRecord(
      { ...parsed.data, logoKey: nextLogoKey },
      options?.id,
    );
    if (oldLogoKeyToClean && !isLogoKeyReferenced(oldLogoKeyToClean)) {
      removeLogoFiles(oldLogoKeyToClean);
    }
    return siteId;
  } catch (error) {
    if (uploadedKey) {
      removeLogoFiles(uploadedKey);
    }
    throw error;
  }
}

export async function toggleAdminSiteFlag(id: string, field: "isPublished" | "isPinned", value: boolean) {
  await requireAdminSession();
  setSiteBooleanField(id, field, value);
}

export async function moveSitesToTrash(ids: string[]): Promise<number> {
  await requireAdminSession();
  return softDeleteSitesRecord(ids);
}

export async function restoreSitesFromTrash(ids: string[]): Promise<number> {
  await requireAdminSession();
  return restoreSitesRecord(ids);
}

export async function purgeSitesFromTrash(ids: string[]): Promise<number> {
  await requireAdminSession();
  const { purgedCount, logoKeysToCheck } = purgeSitesRecord(ids);
  for (const key of logoKeysToCheck) {
    if (!isLogoKeyReferenced(key)) {
      removeLogoFiles(key);
    }
  }
  return purgedCount;
}

export async function getAdminSiteAccounts(siteId: string): Promise<SiteAccountRecord[]> {
  await requireAdminSession();
  return listSiteAccountsRecord(siteId);
}

export async function saveAdminSiteAccount(siteId: string, rawInput: unknown, accountId?: string) {
  await requireAdminSession();
  const parsed = siteAccountInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "账号输入有误", 400);
  }
  return saveSiteAccountRecord(siteId, parsed.data, accountId);
}

export async function toggleAdminSiteAccount(siteId: string, accountId: string, isActive: boolean) {
  await requireAdminSession();
  toggleSiteAccountActiveRecord(siteId, accountId, isActive);
}

export async function removeAdminSiteAccount(siteId: string, accountId: string) {
  await requireAdminSession();
  deleteSiteAccountRecord(siteId, accountId);
}

export async function fetchSiteDraftMetadata(url: string): Promise<FetchedSiteMetadata> {
  await requireAdminSession();
  return fetchSiteMetadata(url);
}

/** 仅在管理员已登录时返回独立私密导航页站点与专属标签列表，未登录返回 null */
export async function getAuthenticatedPrivateNavigationData(): Promise<{
  sites: XSite[];
  tags: PrivateTagSummary[];
} | null> {
  const session = await getAdminSession();
  if (!session) return null;
  return {
    sites: listPublicPrivateSitesRecord(),
    tags: listPublicPrivateTagsRecord(),
  };
}

export async function getAdminPrivateSites(search?: string, tagId?: string): Promise<PrivateSiteRecord[]> {
  await requireAdminSession();
  return listAdminPrivateSitesRecord(search, tagId);
}

export async function getAdminPrivateTags(): Promise<PrivateTagRecord[]> {
  await requireAdminSession();
  return listAdminPrivateTagsRecord();
}

export async function saveAdminPrivateTag(rawInput: unknown, id?: string): Promise<PrivateTagRecord> {
  await requireAdminSession();
  const parsed = privateTagInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "独立标签输入有误", 400);
  }
  return savePrivateTagRecord(parsed.data, id);
}

export async function toggleAdminPrivateTag(id: string, isActive: boolean): Promise<void> {
  await requireAdminSession();
  togglePrivateTagActiveRecord(id, isActive);
}

export async function deleteAdminPrivateTag(id: string): Promise<void> {
  await requireAdminSession();
  deletePrivateTagRecord(id);
}

export async function saveAdminPrivateSite(
  rawInput: unknown,
  options?: { id?: string; logoFile?: File | null; removeLogo?: boolean },
): Promise<PrivateSiteRecord> {
  await requireAdminSession();
  const parsed = privateSiteInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "独立站点输入有误", 400);
  }

  let nextLogoKey = parsed.data.logoKey;
  let uploadedKey: string | null = null;
  if (options?.logoFile && options.logoFile.size > 0) {
    uploadedKey = await processLogoUpload(options.logoFile);
    nextLogoKey = uploadedKey;
  } else if (options?.removeLogo) {
    nextLogoKey = null;
  }

  try {
    const { record, oldLogoKeyToClean } = savePrivateSiteRecordWithLogo(
      { ...parsed.data, logoKey: nextLogoKey },
      options?.id,
    );
    if (oldLogoKeyToClean && !isLogoKeyReferenced(oldLogoKeyToClean)) {
      removeLogoFiles(oldLogoKeyToClean);
    }
    return record;
  } catch (error) {
    if (uploadedKey) {
      removeLogoFiles(uploadedKey);
    }
    throw error;
  }
}

export async function toggleAdminPrivateSite(id: string, isActive: boolean): Promise<void> {
  await requireAdminSession();
  togglePrivateSiteActiveRecord(id, isActive);
}

export async function deleteAdminPrivateSite(id: string): Promise<void> {
  await requireAdminSession();
  const deletedLogoKey = deletePrivateSiteRecord(id);
  if (deletedLogoKey && !isLogoKeyReferenced(deletedLogoKey)) {
    removeLogoFiles(deletedLogoKey);
  }
}

export async function importAdminPrivateSitesJson(rawJson: string): Promise<{ imported: number; skipped: number }> {
  await requireAdminSession();
  const parsed = parseXSites(rawJson);
  return importPrivateSitesRecord(parsed);
}

export async function getAdminPrivateSiteAccounts(privateSiteId: string): Promise<PrivateSiteAccountRecord[]> {
  await requireAdminSession();
  return listPrivateSiteAccountsRecord(privateSiteId);
}

export async function saveAdminPrivateSiteAccount(privateSiteId: string, rawInput: unknown, accountId?: string) {
  await requireAdminSession();
  const parsed = siteAccountInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "账号输入有误", 400);
  }
  return savePrivateSiteAccountRecord(privateSiteId, parsed.data, accountId);
}

export async function toggleAdminPrivateSiteAccount(privateSiteId: string, accountId: string, isActive: boolean) {
  await requireAdminSession();
  togglePrivateSiteAccountActiveRecord(privateSiteId, accountId, isActive);
}

export async function removeAdminPrivateSiteAccount(privateSiteId: string, accountId: string) {
  await requireAdminSession();
  deletePrivateSiteAccountRecord(privateSiteId, accountId);
}
