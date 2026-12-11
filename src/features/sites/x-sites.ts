import "server-only";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { getDatabaseConnection, getDb, privateSiteAccounts, privateSites, privateSiteTags, privateTags } from "@/platform/db";
import { AppError, newId, normalizeHttpUrl } from "@/shared/kernel";

import type {
  PrivateSiteAccountRecord,
  PrivateSiteRecord,
  PrivateTagRecord,
  PrivateTagSummary,
  XSite,
} from "./types";
import type { SiteAccountInput } from "./validators";

export type { PrivateSiteAccountRecord, PrivateSiteRecord, PrivateTagRecord, PrivateTagSummary, XSite };

export class XSitesError extends Error {
  constructor(message = "站点数据格式无效，请检查 JSON 内容。") {
    super(message);
    this.name = "XSitesError";
  }
}

export const privateSiteInputSchema = z.object({
  name: z.string().trim().min(1, "请输入站点名称").max(100, "站点名称最多 100 个字符"),
  url: z.string().trim().min(1, "请输入站点网址").max(2000, "网址最多 2000 个字符"),
  description: z.string().trim().max(2000, "简介最多 2000 个字符").default(""),
  logoKey: z
    .union([z.string().uuid(), z.literal(""), z.null(), z.undefined()])
    .transform((value) => (value ? value : null)),
  tagIds: z.array(z.string().uuid()).max(50, "最多关联 50 个标签").default([]),
  sortOrder: z.coerce.number().int("排序值必须为整数").min(-1_000_000).max(10_000_000).default(0),
  isActive: z.boolean().default(true),
});

export const privateTagInputSchema = z.object({
  name: z.string().trim().min(1, "请输入标签名称").max(40, "标签名称最多 40 个字符"),
  sortOrder: z.coerce.number().int("排序值必须为整数").min(-1_000_000).max(10_000_000).default(0),
  isActive: z.boolean().default(true),
});

export type PrivateSiteInput = z.infer<typeof privateSiteInputSchema>;
export type PrivateSiteRecordInput = Omit<PrivateSiteInput, "logoKey" | "tagIds"> & {
  logoKey?: string | null;
  tagIds?: string[];
};
export type PrivateTagInput = z.infer<typeof privateTagInputSchema>;

/** 解析并校验批量导入的独立站点 JSON 数组（支持 name / url / description） */
export function parseXSites(text: string): XSite[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new XSitesError("JSON 解析失败，请检查括号与引号格式。");
  }
  if (!Array.isArray(value)) {
    throw new XSitesError("导入内容必须是 JSON 数组。");
  }

  const urls = new Set<string>();
  return value.map((entry: unknown, index: number): XSite => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new XSitesError(`第 ${index + 1} 项不是合法对象。`);
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.name !== "string" || !record.name.trim()) {
      throw new XSitesError(`第 ${index + 1} 项缺少有效站点名称。`);
    }
    if (record.description !== undefined && typeof record.description !== "string") {
      throw new XSitesError(`第 ${index + 1} 项简介必须为文本。`);
    }
    if (typeof record.url !== "string" || record.url !== record.url.trim()) {
      throw new XSitesError(`第 ${index + 1} 项网址格式无效。`);
    }

    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeHttpUrl(record.url).url;
    } catch {
      throw new XSitesError(`第 ${index + 1} 项网址必须是合法 HTTP(S) 链接。`);
    }

    const canonical = new URL(normalizedUrl).href;
    if (urls.has(canonical)) {
      throw new XSitesError(`第 ${index + 1} 项存在重复网址: ${record.url}`);
    }
    urls.add(canonical);

    return {
      name: record.name.trim(),
      url: normalizedUrl,
      description: typeof record.description === "string" ? record.description.trim() : "",
    };
  });
}

function mapRow(
  row: typeof privateSites.$inferSelect,
  accountCount = 0,
  tags: PrivateTagSummary[] = [],
): PrivateSiteRecord {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    description: row.description,
    logoKey: row.logoKey,
    tags,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    accountCount,
  };
}

function hydratePrivateSiteTags(privateSiteIds: string[], onlyActive: boolean): Map<string, PrivateTagSummary[]> {
  const tagMap = new Map<string, PrivateTagSummary[]>();
  if (privateSiteIds.length === 0) return tagMap;

  const whereClause = onlyActive
    ? and(inArray(privateSiteTags.privateSiteId, privateSiteIds), eq(privateTags.isActive, true))
    : inArray(privateSiteTags.privateSiteId, privateSiteIds);

  const rows = getDb()
    .select({
      privateSiteId: privateSiteTags.privateSiteId,
      id: privateTags.id,
      name: privateTags.name,
    })
    .from(privateSiteTags)
    .innerJoin(privateTags, eq(privateSiteTags.tagId, privateTags.id))
    .where(whereClause)
    .orderBy(asc(privateTags.sortOrder), asc(privateTags.name))
    .all();

  for (const row of rows) {
    const list = tagMap.get(row.privateSiteId) ?? [];
    list.push({ id: row.id, name: row.name });
    tagMap.set(row.privateSiteId, list);
  }
  return tagMap;
}

/** 读取独立导航页所有已启用站点（由服务层确认管理员已登录后下发） */
export function listPublicPrivateSitesRecord(): XSite[] {
  const rows = getDb()
    .select()
    .from(privateSites)
    .where(eq(privateSites.isActive, true))
    .orderBy(asc(privateSites.sortOrder), desc(privateSites.id))
    .all();

  const tagMap = hydratePrivateSiteTags(
    rows.map((row) => row.id),
    true,
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    url: row.url,
    description: row.description,
    logoKey: row.logoKey,
    tags: tagMap.get(row.id) ?? [],
  }));
}

/** 读取独立导航页已启用的专属标签列表 */
export function listPublicPrivateTagsRecord(): PrivateTagSummary[] {
  return getDb()
    .select({ id: privateTags.id, name: privateTags.name })
    .from(privateTags)
    .where(eq(privateTags.isActive, true))
    .orderBy(asc(privateTags.sortOrder), asc(privateTags.name))
    .all();
}

/** 管理端读取独立导航站点列表（支持关键词与标签组合过滤及账号/标签聚合） */
export function listAdminPrivateSitesRecord(search?: string, tagId?: string): PrivateSiteRecord[] {
  const db = getDb();
  let rows = db
    .select()
    .from(privateSites)
    .orderBy(asc(privateSites.sortOrder), desc(privateSites.id))
    .all();

  if (tagId?.trim()) {
    const taggedIds = new Set(
      db
        .select({ privateSiteId: privateSiteTags.privateSiteId })
        .from(privateSiteTags)
        .where(eq(privateSiteTags.tagId, tagId.trim()))
        .all()
        .map((row) => row.privateSiteId),
    );
    rows = rows.filter((row) => taggedIds.has(row.id));
  }

  const keyword = search?.trim().toLowerCase() ?? "";
  const filtered = keyword
    ? rows.filter(
        (row) =>
          row.name.toLowerCase().includes(keyword) ||
          row.url.toLowerCase().includes(keyword) ||
          row.description.toLowerCase().includes(keyword),
      )
    : rows;

  if (filtered.length === 0) return [];

  const ids = filtered.map((row) => row.id);
  const countRows = db
    .select({
      privateSiteId: privateSiteAccounts.privateSiteId,
      total: sql<number>`count(*)`,
    })
    .from(privateSiteAccounts)
    .where(inArray(privateSiteAccounts.privateSiteId, ids))
    .groupBy(privateSiteAccounts.privateSiteId)
    .all();

  const countMap = new Map<string, number>();
  for (const row of countRows) {
    countMap.set(row.privateSiteId, row.total);
  }
  const tagMap = hydratePrivateSiteTags(ids, false);

  return filtered.map((row) => mapRow(row, countMap.get(row.id) ?? 0, tagMap.get(row.id) ?? []));
}

/** 新建或更新单条独立导航站点，同时同步标签关联并返回需要回收的旧 Logo 键 */
export function savePrivateSiteRecordWithLogo(
  input: PrivateSiteRecordInput,
  id?: string,
): { record: PrivateSiteRecord; oldLogoKeyToClean: string | null } {
  const db = getDb();
  const normalized = normalizeHttpUrl(input.url);
  const nextLogoKey = input.logoKey ?? null;
  const shouldUpdateTags = input.tagIds !== undefined;
  const uniqueTagIds = shouldUpdateTags ? [...new Set(input.tagIds)] : [];
  const now = Date.now();

  const conflict = db
    .select({ id: privateSites.id })
    .from(privateSites)
    .where(eq(privateSites.url, normalized.url))
    .get();
  if (conflict && conflict.id !== id) {
    throw new AppError("CONFLICT", "该网址已存在于独立导航列表中", 409);
  }

  if (uniqueTagIds.length > 0) {
    const foundTags = db
      .select({ id: privateTags.id })
      .from(privateTags)
      .where(inArray(privateTags.id, uniqueTagIds))
      .all();
    if (foundTags.length !== uniqueTagIds.length) {
      throw new AppError("NOT_FOUND", "包含不存在的独立标签", 404);
    }
  }

  let oldLogoKeyToClean: string | null = null;
  let targetId = id;

  getDatabaseConnection().sqlite.transaction(() => {
    if (id) {
      const existing = db.select().from(privateSites).where(eq(privateSites.id, id)).get();
      if (!existing) {
        throw new AppError("NOT_FOUND", "独立站点不存在", 404);
      }
      if (existing.logoKey && existing.logoKey !== nextLogoKey) {
        oldLogoKeyToClean = existing.logoKey;
      }
      db.update(privateSites)
        .set({
          name: input.name,
          url: normalized.url,
          description: input.description,
          logoKey: nextLogoKey,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
          updatedAt: now,
        })
        .where(eq(privateSites.id, id))
        .run();

      if (shouldUpdateTags) {
        db.delete(privateSiteTags).where(eq(privateSiteTags.privateSiteId, id)).run();
      }
    } else {
      targetId = newId();
      db.insert(privateSites)
        .values({
          id: targetId,
          name: input.name,
          url: normalized.url,
          description: input.description,
          logoKey: nextLogoKey,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    if (shouldUpdateTags && uniqueTagIds.length > 0 && targetId) {
      db.insert(privateSiteTags)
        .values(uniqueTagIds.map((tagId) => ({ privateSiteId: targetId!, tagId })))
        .run();
    }
  })();

  const saved = db.select().from(privateSites).where(eq(privateSites.id, targetId!)).get()!;
  const accountCount =
    db
      .select({ total: sql<number>`count(*)` })
      .from(privateSiteAccounts)
      .where(eq(privateSiteAccounts.privateSiteId, targetId!))
      .get()?.total ?? 0;
  const tags = hydratePrivateSiteTags([targetId!], false).get(targetId!) ?? [];
  return { record: mapRow(saved, accountCount, tags), oldLogoKeyToClean };
}

/** 新建或更新单条独立导航站点 */
export function savePrivateSiteRecord(input: PrivateSiteRecordInput, id?: string): PrivateSiteRecord {
  return savePrivateSiteRecordWithLogo(input, id).record;
}

export function togglePrivateSiteActiveRecord(id: string, isActive: boolean): void {
  const result = getDb()
    .update(privateSites)
    .set({ isActive, updatedAt: Date.now() })
    .where(eq(privateSites.id, id))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "独立站点不存在", 404);
  }
}

/** 删除独立导航站点并返回其原先绑定的 Logo 键（便于清理孤儿图标文件） */
export function deletePrivateSiteRecord(id: string): string | null {
  const db = getDb();
  const existing = db.select({ logoKey: privateSites.logoKey }).from(privateSites).where(eq(privateSites.id, id)).get();
  if (!existing) {
    throw new AppError("NOT_FOUND", "独立站点不存在", 404);
  }
  db.delete(privateSites).where(eq(privateSites.id, id)).run();
  return existing.logoKey ?? null;
}

/** 批量导入独立导航站点（已存在同 URL 自动跳过，保留原排序顺序） */
export function importPrivateSitesRecord(items: XSite[]): { imported: number; skipped: number } {
  const db = getDb();
  const { sqlite } = getDatabaseConnection();
  const now = Date.now();

  return sqlite.transaction(() => {
    const existingRows = db.select({ url: privateSites.url, sortOrder: privateSites.sortOrder }).from(privateSites).all();
    const existingUrls = new Set(existingRows.map((row) => new URL(row.url).href));
    let nextSort = existingRows.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;

    let imported = 0;
    let skipped = 0;

    for (const item of items) {
      const normalizedUrl = normalizeHttpUrl(item.url).url;
      const canonical = new URL(normalizedUrl).href;
      if (existingUrls.has(canonical)) {
        skipped += 1;
        continue;
      }

      db.insert(privateSites)
        .values({
          id: newId(),
          name: item.name.trim(),
          url: normalizedUrl,
          description: item.description.trim(),
          logoKey: item.logoKey ?? null,
          sortOrder: nextSort,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      existingUrls.add(canonical);
      nextSort += 1;
      imported += 1;
    }

    return { imported, skipped };
  })();
}

/** 查询单个独立导航站点下的全部外网账号资料 */
export function listPrivateSiteAccountsRecord(privateSiteId: string): PrivateSiteAccountRecord[] {
  const db = getDb();
  const site = db.select({ id: privateSites.id }).from(privateSites).where(eq(privateSites.id, privateSiteId)).get();
  if (!site) {
    throw new AppError("NOT_FOUND", "所属独立站点不存在", 404);
  }
  return db
    .select()
    .from(privateSiteAccounts)
    .where(eq(privateSiteAccounts.privateSiteId, privateSiteId))
    .orderBy(desc(privateSiteAccounts.isActive), desc(privateSiteAccounts.updatedAt), asc(privateSiteAccounts.id))
    .all();
}

/** 新增或更新独立导航站点的外网账号资料 */
export function savePrivateSiteAccountRecord(
  privateSiteId: string,
  input: SiteAccountInput,
  accountId?: string,
): PrivateSiteAccountRecord {
  const db = getDb();
  const site = db.select({ id: privateSites.id }).from(privateSites).where(eq(privateSites.id, privateSiteId)).get();
  if (!site) {
    throw new AppError("NOT_FOUND", "所属独立站点不存在", 404);
  }

  const now = Date.now();
  if (accountId) {
    const result = db
      .update(privateSiteAccounts)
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
      .where(and(eq(privateSiteAccounts.id, accountId), eq(privateSiteAccounts.privateSiteId, privateSiteId)))
      .run();
    if (result.changes === 0) {
      throw new AppError("NOT_FOUND", "账号资料不存在", 404);
    }
    return db.select().from(privateSiteAccounts).where(eq(privateSiteAccounts.id, accountId)).get()!;
  }

  const newAccountId = newId();
  db.insert(privateSiteAccounts)
    .values({
      id: newAccountId,
      privateSiteId,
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
  return db.select().from(privateSiteAccounts).where(eq(privateSiteAccounts.id, newAccountId)).get()!;
}

/** 切换独立导航站点账号的启用状态 */
export function togglePrivateSiteAccountActiveRecord(
  privateSiteId: string,
  accountId: string,
  isActive: boolean,
): void {
  const db = getDb();
  const site = db.select({ id: privateSites.id }).from(privateSites).where(eq(privateSites.id, privateSiteId)).get();
  if (!site) {
    throw new AppError("NOT_FOUND", "所属独立站点不存在", 404);
  }
  const result = db
    .update(privateSiteAccounts)
    .set({ isActive, updatedAt: Date.now() })
    .where(and(eq(privateSiteAccounts.id, accountId), eq(privateSiteAccounts.privateSiteId, privateSiteId)))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "账号资料不存在", 404);
  }
}

/** 物理删除独立导航站点的单条账号资料 */
export function deletePrivateSiteAccountRecord(privateSiteId: string, accountId: string): void {
  const result = getDb()
    .delete(privateSiteAccounts)
    .where(and(eq(privateSiteAccounts.id, accountId), eq(privateSiteAccounts.privateSiteId, privateSiteId)))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "账号资料不存在", 404);
  }
}

/** 管理端读取全部独立导航标签及其关联站点数量 */
export function listAdminPrivateTagsRecord(): PrivateTagRecord[] {
  const db = getDb();
  const rows = db
    .select()
    .from(privateTags)
    .orderBy(asc(privateTags.sortOrder), asc(privateTags.name))
    .all();

  if (rows.length === 0) return [];

  const counts = db
    .select({
      tagId: privateSiteTags.tagId,
      total: sql<number>`count(*)`,
    })
    .from(privateSiteTags)
    .groupBy(privateSiteTags.tagId)
    .all();

  const countMap = new Map<string, number>();
  for (const row of counts) {
    countMap.set(row.tagId, row.total);
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    siteCount: countMap.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

/** 新建或更新独立导航专属标签 */
export function savePrivateTagRecord(input: PrivateTagInput, id?: string): PrivateTagRecord {
  const db = getDb();
  const now = Date.now();
  const normalizedName = input.name.trim().toLowerCase();

  const conflict = db
    .select({ id: privateTags.id })
    .from(privateTags)
    .where(sql`lower(${privateTags.name}) = ${normalizedName}`)
    .get();
  if (conflict && conflict.id !== id) {
    throw new AppError("CONFLICT", "已存在同名独立标签", 409);
  }

  if (id) {
    const result = db
      .update(privateTags)
      .set({
        name: input.name.trim(),
        sortOrder: input.sortOrder,
        isActive: input.isActive,
        updatedAt: now,
      })
      .where(eq(privateTags.id, id))
      .run();
    if (result.changes === 0) {
      throw new AppError("NOT_FOUND", "独立标签不存在", 404);
    }
    const updated = db.select().from(privateTags).where(eq(privateTags.id, id)).get()!;
    const siteCount =
      db
        .select({ total: sql<number>`count(*)` })
        .from(privateSiteTags)
        .where(eq(privateSiteTags.tagId, id))
        .get()?.total ?? 0;
    return { ...updated, siteCount };
  }

  const nextId = newId();
  db.insert(privateTags)
    .values({
      id: nextId,
      name: input.name.trim(),
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const created = db.select().from(privateTags).where(eq(privateTags.id, nextId)).get()!;
  return { ...created, siteCount: 0 };
}

/** 切换独立标签启停状态 */
export function togglePrivateTagActiveRecord(id: string, isActive: boolean): void {
  const result = getDb()
    .update(privateTags)
    .set({ isActive, updatedAt: Date.now() })
    .where(eq(privateTags.id, id))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "独立标签不存在", 404);
  }
}

/** 删除独立标签（自动解除与独立站点的关联，不删除站点本身） */
export function deletePrivateTagRecord(id: string): void {
  const result = getDb().delete(privateTags).where(eq(privateTags.id, id)).run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "独立标签不存在", 404);
  }
}
