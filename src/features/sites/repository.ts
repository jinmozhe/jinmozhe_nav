import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import {
  categories,
  getDatabaseConnection,
  getDb,
  privateSiteAccounts,
  privateSites,
  siteAccounts,
  sites,
  siteSettings,
  siteTags,
  tags,
} from "@/platform/db";
import { AppError, escapeLikePattern, newId, normalizeHttpUrl } from "@/shared/kernel";

import type { SiteAccountInput, SiteInput } from "./validators";

export type CategorySummary = {
  id: string;
  name: string;
  iconKey: string | null;
  requiresLogin: boolean;
};

export type TagSummary = {
  id: string;
  name: string;
};

export type CrossTagSummary = TagSummary & {
  siteCount: number;
};

export type PublicSiteItem = {
  id: string;
  name: string;
  url: string;
  host: string;
  description: string;
  isPinned: boolean;
  logoKey: string | null;
  category: CategorySummary;
  tags: TagSummary[];
};

export type AdminSiteItem = {
  id: string;
  name: string;
  url: string;
  host: string;
  description: string;
  categoryId: string | null;
  category: CategorySummary | null;
  tags: TagSummary[];
  logoKey: string | null;
  sortOrder: number;
  isPublished: boolean;
  isPinned: boolean;
  deletedAt: number | null;
  updatedAt: number;
  accountCount: number;
};

export type SiteGroupPreview = {
  category: CategorySummary & { description: string };
  total: number;
  items: PublicSiteItem[];
};

export type SiteAccountRecord = typeof siteAccounts.$inferSelect;

function hydratePublicSites(
  rows: Array<{
    site: typeof sites.$inferSelect;
    category: typeof categories.$inferSelect;
  }>,
): PublicSiteItem[] {
  if (rows.length === 0) return [];
  const db = getDb();
  const siteIds = rows.map((row) => row.site.id);
  const tagRows = db
    .select({
      siteId: siteTags.siteId,
      tag: tags,
    })
    .from(siteTags)
    .innerJoin(tags, eq(siteTags.tagId, tags.id))
    .where(and(inArray(siteTags.siteId, siteIds), eq(tags.isActive, true)))
    .orderBy(asc(tags.sortOrder), asc(tags.name))
    .all();

  const tagMap = new Map<string, TagSummary[]>();
  for (const row of tagRows) {
    const list = tagMap.get(row.siteId) ?? [];
    list.push({ id: row.tag.id, name: row.tag.name });
    tagMap.set(row.siteId, list);
  }

  return rows.map(({ site, category }) => ({
    id: site.id,
    name: site.name,
    url: site.url,
    host: site.host,
    description: site.description,
    isPinned: site.isPinned,
    logoKey: site.logoKey,
    category: {
      id: category.id,
      name: category.name,
      iconKey: category.iconKey,
      requiresLogin: category.requiresLogin,
    },
    tags: tagMap.get(site.id) ?? [],
  }));
}

export function listPublicSiteGroups(isAuthenticated: boolean): SiteGroupPreview[] {
  const db = getDb();
  const visibleCats = db
    .select()
    .from(categories)
    .where(
      isAuthenticated
        ? eq(categories.isActive, true)
        : and(eq(categories.isActive, true), eq(categories.requiresLogin, false)),
    )
    .orderBy(asc(categories.sortOrder), asc(categories.name))
    .all();

  if (visibleCats.length === 0) return [];
  const catIds = visibleCats.map((item) => item.id);

  const allPublished = db
    .select({ site: sites, category: categories })
    .from(sites)
    .innerJoin(categories, eq(sites.categoryId, categories.id))
    .where(and(isNull(sites.deletedAt), eq(sites.isPublished, true), inArray(sites.categoryId, catIds)))
    .orderBy(asc(sites.sortOrder), desc(sites.id))
    .all();

  const grouped = new Map<string, Array<{ site: typeof sites.$inferSelect; category: typeof categories.$inferSelect }>>();
  for (const row of allPublished) {
    const catId = row.category.id;
    const list = grouped.get(catId) ?? [];
    list.push(row);
    grouped.set(catId, list);
  }

  const results: SiteGroupPreview[] = [];
  for (const cat of visibleCats) {
    const rows = grouped.get(cat.id);
    if (!rows || rows.length === 0) continue;
    results.push({
      category: {
        id: cat.id,
        name: cat.name,
        iconKey: cat.iconKey,
        requiresLogin: cat.requiresLogin,
        description: cat.description,
      },
      total: rows.length,
      items: hydratePublicSites(rows.slice(0, 8)),
    });
  }
  return results;
}

export function listPublicSites(params: {
  isAuthenticated: boolean;
  page: number;
  pageSize: number;
  search?: string;
  categoryId?: string;
  tagId?: string;
  pinnedOnly?: boolean;
}): { items: PublicSiteItem[]; total: number } {
  const db = getDb();
  const conditions = [
    isNull(sites.deletedAt),
    eq(sites.isPublished, true),
    eq(categories.isActive, true),
  ];

  if (!params.isAuthenticated) {
    conditions.push(eq(categories.requiresLogin, false));
  }
  if (params.pinnedOnly) {
    conditions.push(eq(sites.isPinned, true));
  }

  const cleanSearch = params.search?.trim().toLowerCase() ?? "";
  if (cleanSearch) {
    const pattern = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push(
      or(
        sql`${sites.nameSearch} LIKE ${pattern} ESCAPE '\\'`,
        sql`${sites.host} LIKE ${pattern} ESCAPE '\\'`,
      )!,
    );
  } else {
    if (params.categoryId) {
      conditions.push(eq(sites.categoryId, params.categoryId));
    }
    if (params.tagId) {
      const taggedIds = db
        .select({ siteId: siteTags.siteId })
        .from(siteTags)
        .innerJoin(tags, eq(siteTags.tagId, tags.id))
        .where(and(eq(siteTags.tagId, params.tagId), eq(tags.isActive, true)))
        .all()
        .map((row) => row.siteId);
      if (taggedIds.length === 0) {
        return { items: [], total: 0 };
      }
      conditions.push(inArray(sites.id, taggedIds));
    }
  }

  const whereClause = and(...conditions);
  const totalRow = db
    .select({ total: sql<number>`count(*)` })
    .from(sites)
    .innerJoin(categories, eq(sites.categoryId, categories.id))
    .where(whereClause)
    .get();
  const total = totalRow?.total ?? 0;
  if (total === 0) return { items: [], total: 0 };

  const offset = (params.page - 1) * params.pageSize;
  const rows = db
    .select({ site: sites, category: categories })
    .from(sites)
    .innerJoin(categories, eq(sites.categoryId, categories.id))
    .where(whereClause)
    .orderBy(asc(sites.sortOrder), desc(sites.id))
    .limit(params.pageSize)
    .offset(offset)
    .all();

  return { items: hydratePublicSites(rows), total };
}

export function countVisibleSitesInCategory(categoryId: string, isAuthenticated: boolean): number {
  const db = getDb();
  const catCondition = isAuthenticated
    ? and(eq(categories.id, categoryId), eq(categories.isActive, true))
    : and(eq(categories.id, categoryId), eq(categories.isActive, true), eq(categories.requiresLogin, false));

  const row = db
    .select({ total: sql<number>`count(*)` })
    .from(sites)
    .innerJoin(categories, eq(sites.categoryId, categories.id))
    .where(and(catCondition, isNull(sites.deletedAt), eq(sites.isPublished, true)))
    .get();

  return row?.total ?? 0;
}

export function listCrossTagsForCategory(categoryId: string, isAuthenticated: boolean): CrossTagSummary[] {
  const db = getDb();
  const catCondition = isAuthenticated
    ? and(eq(categories.id, categoryId), eq(categories.isActive, true))
    : and(eq(categories.id, categoryId), eq(categories.isActive, true), eq(categories.requiresLogin, false));

  const rows = db
    .select({
      id: tags.id,
      name: tags.name,
      sortOrder: tags.sortOrder,
      siteCount: sql<number>`count(distinct ${sites.id})`,
    })
    .from(tags)
    .innerJoin(siteTags, eq(tags.id, siteTags.tagId))
    .innerJoin(sites, eq(siteTags.siteId, sites.id))
    .innerJoin(categories, eq(sites.categoryId, categories.id))
    .where(and(catCondition, isNull(sites.deletedAt), eq(sites.isPublished, true), eq(tags.isActive, true)))
    .groupBy(tags.id, tags.name, tags.sortOrder)
    .orderBy(asc(tags.sortOrder), asc(tags.name))
    .all();

  return rows.map(({ id, name, siteCount }) => ({ id, name, siteCount }));
}

export function listCrossCategoriesForTag(tagId: string, isAuthenticated: boolean): CategorySummary[] {
  const db = getDb();
  const catCondition = isAuthenticated
    ? eq(categories.isActive, true)
    : and(eq(categories.isActive, true), eq(categories.requiresLogin, false));

  const rows = db
    .selectDistinct({
      id: categories.id,
      name: categories.name,
      iconKey: categories.iconKey,
      requiresLogin: categories.requiresLogin,
      sortOrder: categories.sortOrder,
    })
    .from(categories)
    .innerJoin(sites, eq(categories.id, sites.categoryId))
    .innerJoin(siteTags, eq(sites.id, siteTags.siteId))
    .innerJoin(tags, eq(siteTags.tagId, tags.id))
    .where(
      and(
        catCondition,
        isNull(sites.deletedAt),
        eq(sites.isPublished, true),
        eq(tags.id, tagId),
        eq(tags.isActive, true),
      ),
    )
    .orderBy(asc(categories.sortOrder), asc(categories.name))
    .all();

  return rows.map(({ id, name, iconKey, requiresLogin }) => ({ id, name, iconKey, requiresLogin }));
}

export function findVisibleSiteById(siteId: string, isAuthenticated: boolean): PublicSiteItem | null {
  const db = getDb();
  const conditions = [
    eq(sites.id, siteId),
    isNull(sites.deletedAt),
    eq(sites.isPublished, true),
    eq(categories.isActive, true),
  ];
  if (!isAuthenticated) {
    conditions.push(eq(categories.requiresLogin, false));
  }
  const row = db
    .select({ site: sites, category: categories })
    .from(sites)
    .innerJoin(categories, eq(sites.categoryId, categories.id))
    .where(and(...conditions))
    .get();
  if (!row) return null;
  return hydratePublicSites([row])[0] ?? null;
}

export function canAccessLogoKey(logoKey: string, isAuthenticated: boolean): boolean {
  // 管理员已登录时可读取所有本地图标（含待保存抓取预览及独立站点停用图标，文件存在性由存储层校验）
  if (isAuthenticated) {
    return true;
  }

  const db = getDb();
  const settingRow = db.select().from(siteSettings).where(eq(siteSettings.id, "default")).get();
  if (settingRow?.siteLogoKey === logoKey) return true;

  const publicSite = db
    .select({ id: sites.id })
    .from(sites)
    .innerJoin(categories, eq(sites.categoryId, categories.id))
    .where(
      and(
        eq(sites.logoKey, logoKey),
        isNull(sites.deletedAt),
        eq(sites.isPublished, true),
        eq(categories.isActive, true),
        eq(categories.requiresLogin, false),
      ),
    )
    .get();

  if (publicSite) return true;

  // 独立私密导航页仅管理员登录后可访问，未登录时禁止读取独立站点图标
  return false;
}

export function listAdminSites(params: {
  page: number;
  pageSize: number;
  search?: string;
  categoryId?: string;
  tagId?: string;
  status?: "published" | "draft" | "pinned";
  deleted: boolean;
}): { items: AdminSiteItem[]; total: number } {
  const db = getDb();
  const conditions = [params.deleted ? isNotNull(sites.deletedAt) : isNull(sites.deletedAt)];

  const cleanSearch = params.search?.trim().toLowerCase() ?? "";
  if (cleanSearch) {
    const pattern = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push(
      or(
        sql`${sites.nameSearch} LIKE ${pattern} ESCAPE '\\'`,
        sql`${sites.host} LIKE ${pattern} ESCAPE '\\'`,
      )!,
    );
  }
  if (params.categoryId === "__uncategorized__") {
    conditions.push(isNull(sites.categoryId));
  } else if (params.categoryId) {
    conditions.push(eq(sites.categoryId, params.categoryId));
  }
  if (params.status === "published") {
    conditions.push(eq(sites.isPublished, true));
  } else if (params.status === "draft") {
    conditions.push(eq(sites.isPublished, false));
  } else if (params.status === "pinned") {
    conditions.push(eq(sites.isPinned, true));
  }
  if (params.tagId) {
    const taggedIds = db
      .select({ siteId: siteTags.siteId })
      .from(siteTags)
      .where(eq(siteTags.tagId, params.tagId))
      .all()
      .map((row) => row.siteId);
    if (taggedIds.length === 0) return { items: [], total: 0 };
    conditions.push(inArray(sites.id, taggedIds));
  }

  const whereClause = and(...conditions);
  const total = db.select({ total: sql<number>`count(*)` }).from(sites).where(whereClause).get()?.total ?? 0;
  if (total === 0) return { items: [], total: 0 };

  const offset = (params.page - 1) * params.pageSize;
  const rows = db
    .select()
    .from(sites)
    .where(whereClause)
    .orderBy(params.deleted ? desc(sites.deletedAt) : asc(sites.sortOrder), desc(sites.id))
    .limit(params.pageSize)
    .offset(offset)
    .all();

  const siteIds = rows.map((row) => row.id);
  const catIds = [...new Set(rows.map((row) => row.categoryId).filter((v): v is string => Boolean(v)))];
  const catMap = new Map<string, CategorySummary>();
  if (catIds.length > 0) {
    for (const cat of db.select().from(categories).where(inArray(categories.id, catIds)).all()) {
      catMap.set(cat.id, {
        id: cat.id,
        name: cat.name,
        iconKey: cat.iconKey,
        requiresLogin: cat.requiresLogin,
      });
    }
  }

  const tagMap = new Map<string, TagSummary[]>();
  const tagRows = db
    .select({ siteId: siteTags.siteId, tag: tags })
    .from(siteTags)
    .innerJoin(tags, eq(siteTags.tagId, tags.id))
    .where(inArray(siteTags.siteId, siteIds))
    .orderBy(asc(tags.sortOrder), asc(tags.name))
    .all();
  for (const row of tagRows) {
    const list = tagMap.get(row.siteId) ?? [];
    list.push({ id: row.tag.id, name: row.tag.name });
    tagMap.set(row.siteId, list);
  }

  const accountCountMap = new Map<string, number>();
  const accCounts = db
    .select({ siteId: siteAccounts.siteId, total: sql<number>`count(*)` })
    .from(siteAccounts)
    .where(inArray(siteAccounts.siteId, siteIds))
    .groupBy(siteAccounts.siteId)
    .all();
  for (const row of accCounts) {
    accountCountMap.set(row.siteId, row.total);
  }

  return {
    total,
    items: rows.map((site) => ({
      id: site.id,
      name: site.name,
      url: site.url,
      host: site.host,
      description: site.description,
      categoryId: site.categoryId,
      category: site.categoryId ? (catMap.get(site.categoryId) ?? null) : null,
      tags: tagMap.get(site.id) ?? [],
      logoKey: site.logoKey,
      sortOrder: site.sortOrder,
      isPublished: site.isPublished,
      isPinned: site.isPinned,
      deletedAt: site.deletedAt,
      updatedAt: site.updatedAt,
      accountCount: accountCountMap.get(site.id) ?? 0,
    })),
  };
}

export function saveSiteRecord(input: SiteInput, id?: string): { siteId: string; oldLogoKeyToClean: string | null } {
  const db = getDb();
  const { url, host } = normalizeHttpUrl(input.url);
  if (!input.categoryId && (input.isPublished || input.isPinned)) {
    throw new AppError("INVALID_INPUT", "未分类站点不能发布或置顶，请先选择分类", 400);
  }
  if (input.categoryId) {
    const cat = db.select().from(categories).where(eq(categories.id, input.categoryId)).get();
    if (!cat) throw new AppError("NOT_FOUND", "所选分类不存在", 404);
  }
  const uniqueTagIds = [...new Set(input.tagIds)];
  if (uniqueTagIds.length > 0) {
    const foundTags = db.select({ id: tags.id }).from(tags).where(inArray(tags.id, uniqueTagIds)).all();
    if (foundTags.length !== uniqueTagIds.length) {
      throw new AppError("NOT_FOUND", "包含不存在的标签", 404);
    }
  }

  const now = Date.now();
  let oldLogoKeyToClean: string | null = null;
  let targetId = id;

  getDatabaseConnection().sqlite.transaction(() => {
    if (id) {
      const existing = db.select().from(sites).where(eq(sites.id, id)).get();
      if (!existing) throw new AppError("NOT_FOUND", "站点不存在", 404);
      if (existing.deletedAt !== null) {
        throw new AppError("CONFLICT", "回收站中的站点不允许编辑，请先恢复", 409);
      }
      if (existing.logoKey && existing.logoKey !== input.logoKey) {
        oldLogoKeyToClean = existing.logoKey;
      }
      db.update(sites)
        .set({
          name: input.name,
          nameSearch: input.name.toLowerCase(),
          url,
          host,
          description: input.description,
          categoryId: input.categoryId,
          logoKey: input.logoKey,
          sortOrder: input.sortOrder,
          isPublished: input.isPublished,
          isPinned: input.isPinned,
          updatedAt: now,
        })
        .where(eq(sites.id, id))
        .run();
      db.delete(siteTags).where(eq(siteTags.siteId, id)).run();
    } else {
      targetId = newId();
      db.insert(sites)
        .values({
          id: targetId,
          name: input.name,
          nameSearch: input.name.toLowerCase(),
          url,
          host,
          description: input.description,
          categoryId: input.categoryId,
          logoKey: input.logoKey,
          sortOrder: input.sortOrder,
          isPublished: input.isPublished,
          isPinned: input.isPinned,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    if (uniqueTagIds.length > 0 && targetId) {
      db.insert(siteTags)
        .values(uniqueTagIds.map((tagId) => ({ siteId: targetId!, tagId })))
        .run();
    }
  })();

  return { siteId: targetId!, oldLogoKeyToClean };
}

export function isLogoKeyReferenced(logoKey: string): boolean {
  const db = getDb();
  const inSite = db.select({ id: sites.id }).from(sites).where(eq(sites.logoKey, logoKey)).get();
  if (inSite) return true;
  const inPrivateSite = db
    .select({ id: privateSites.id })
    .from(privateSites)
    .where(eq(privateSites.logoKey, logoKey))
    .get();
  if (inPrivateSite) return true;
  const inSetting = db.select({ id: siteSettings.id }).from(siteSettings).where(eq(siteSettings.siteLogoKey, logoKey)).get();
  return Boolean(inSetting);
}

export function setSiteBooleanField(id: string, field: "isPublished" | "isPinned", value: boolean): void {
  const db = getDb();
  const existing = db.select().from(sites).where(eq(sites.id, id)).get();
  if (!existing) throw new AppError("NOT_FOUND", "站点不存在", 404);
  if (existing.deletedAt !== null) {
    throw new AppError("CONFLICT", "回收站中的站点不可调整该状态", 409);
  }
  if (value && !existing.categoryId) {
    throw new AppError("INVALID_INPUT", "未分类站点不能发布或置顶，请先选择分类", 400);
  }
  db.update(sites)
    .set({ [field]: value, updatedAt: Date.now() })
    .where(eq(sites.id, id))
    .run();
}

export function softDeleteSitesRecord(ids: string[]): number {
  if (ids.length === 0) return 0;
  const now = Date.now();
  const result = getDb()
    .update(sites)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(inArray(sites.id, ids), isNull(sites.deletedAt)))
    .run();
  return result.changes;
}

export function restoreSitesRecord(ids: string[]): number {
  if (ids.length === 0) return 0;
  const result = getDb()
    .update(sites)
    .set({ deletedAt: null, updatedAt: Date.now() })
    .where(and(inArray(sites.id, ids), isNotNull(sites.deletedAt)))
    .run();
  return result.changes;
}

export function purgeSitesRecord(ids: string[]): { purgedCount: number; logoKeysToCheck: string[] } {
  if (ids.length === 0) return { purgedCount: 0, logoKeysToCheck: [] };
  const db = getDb();
  const uniqueIds = [...new Set(ids)];

  const logoKeysToCheck = getDatabaseConnection().sqlite.transaction(() => {
    const targets = db.select().from(sites).where(inArray(sites.id, uniqueIds)).all();
    if (targets.length !== uniqueIds.length) {
      throw new AppError("NOT_FOUND", "部分目标站点不存在", 404);
    }
    if (targets.some((item) => item.deletedAt === null)) {
      throw new AppError("CONFLICT", "仅允许永久删除回收站内的站点", 409);
    }
    const keys = [...new Set(targets.map((item) => item.logoKey).filter((v): v is string => Boolean(v)))];
    db.delete(sites).where(inArray(sites.id, uniqueIds)).run();
    return keys;
  })();

  return { purgedCount: uniqueIds.length, logoKeysToCheck };
}

export function listSiteAccountsRecord(siteId: string): SiteAccountRecord[] {
  return getDb()
    .select()
    .from(siteAccounts)
    .where(eq(siteAccounts.siteId, siteId))
    .orderBy(desc(siteAccounts.isActive), desc(siteAccounts.updatedAt), asc(siteAccounts.id))
    .all();
}

export function saveSiteAccountRecord(siteId: string, input: SiteAccountInput, accountId?: string): SiteAccountRecord {
  const db = getDb();
  const site = db.select().from(sites).where(eq(sites.id, siteId)).get();
  if (!site) throw new AppError("NOT_FOUND", "所属站点不存在", 404);
  if (site.deletedAt !== null) {
    throw new AppError("CONFLICT", "回收站中的站点禁止编辑账号资料", 409);
  }

  const now = Date.now();
  if (accountId) {
    const result = db
      .update(siteAccounts)
      .set({
        label: "",
        email: input.email,
        username: input.username,
        password: input.password,
        notes: input.notes,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
        updatedAt: now,
      })
      .where(and(eq(siteAccounts.id, accountId), eq(siteAccounts.siteId, siteId)))
      .run();
    if (result.changes === 0) throw new AppError("NOT_FOUND", "账号资料不存在", 404);
    return db.select().from(siteAccounts).where(eq(siteAccounts.id, accountId)).get()!;
  }

  const newAccountId = newId();
  db.insert(siteAccounts)
    .values({
      id: newAccountId,
      siteId,
      label: "",
      email: input.email,
      username: input.username,
      password: input.password,
      notes: input.notes,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return db.select().from(siteAccounts).where(eq(siteAccounts.id, newAccountId)).get()!;
}

export function toggleSiteAccountActiveRecord(siteId: string, accountId: string, isActive: boolean): void {
  const db = getDb();
  const site = db.select({ deletedAt: sites.deletedAt }).from(sites).where(eq(sites.id, siteId)).get();
  if (!site) throw new AppError("NOT_FOUND", "所属站点不存在", 404);
  if (site.deletedAt !== null) throw new AppError("CONFLICT", "回收站站点账号不可调整状态", 409);

  const result = db
    .update(siteAccounts)
    .set({ isActive, updatedAt: Date.now() })
    .where(and(eq(siteAccounts.id, accountId), eq(siteAccounts.siteId, siteId)))
    .run();
  if (result.changes === 0) throw new AppError("NOT_FOUND", "账号资料不存在", 404);
}

export function deleteSiteAccountRecord(siteId: string, accountId: string): void {
  const result = getDb()
    .delete(siteAccounts)
    .where(and(eq(siteAccounts.id, accountId), eq(siteAccounts.siteId, siteId)))
    .run();
  if (result.changes === 0) throw new AppError("NOT_FOUND", "账号资料不存在", 404);
}

export function getDashboardStats() {
  const db = getDb();
  const totalSites = db.select({ total: sql<number>`count(*)` }).from(sites).where(isNull(sites.deletedAt)).get()?.total ?? 0;
  const publishedSites =
    db
      .select({ total: sql<number>`count(*)` })
      .from(sites)
      .where(and(isNull(sites.deletedAt), eq(sites.isPublished, true)))
      .get()?.total ?? 0;
  const pinnedSites =
    db
      .select({ total: sql<number>`count(*)` })
      .from(sites)
      .where(and(isNull(sites.deletedAt), eq(sites.isPublished, true), eq(sites.isPinned, true)))
      .get()?.total ?? 0;
  const trashSites =
    db.select({ total: sql<number>`count(*)` }).from(sites).where(isNotNull(sites.deletedAt)).get()?.total ?? 0;
  const hiddenCategories =
    db
      .select({ total: sql<number>`count(*)` })
      .from(categories)
      .where(eq(categories.requiresLogin, true))
      .get()?.total ?? 0;
  const totalCategories = db.select({ total: sql<number>`count(*)` }).from(categories).get()?.total ?? 0;
  const totalTags = db.select({ total: sql<number>`count(*)` }).from(tags).get()?.total ?? 0;
  const siteAccountTotal = db.select({ total: sql<number>`count(*)` }).from(siteAccounts).get()?.total ?? 0;
  const privateAccountTotal = db.select({ total: sql<number>`count(*)` }).from(privateSiteAccounts).get()?.total ?? 0;
  const totalAccounts = siteAccountTotal + privateAccountTotal;
  const totalPrivateSites = db.select({ total: sql<number>`count(*)` }).from(privateSites).get()?.total ?? 0;
  const activePrivateSites =
    db.select({ total: sql<number>`count(*)` }).from(privateSites).where(eq(privateSites.isActive, true)).get()?.total ?? 0;

  return {
    totalSites,
    publishedSites,
    pinnedSites,
    trashSites,
    totalCategories,
    hiddenCategories,
    totalTags,
    totalAccounts,
    totalPrivateSites,
    activePrivateSites,
  };
}
