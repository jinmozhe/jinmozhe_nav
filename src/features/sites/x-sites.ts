import "server-only";

import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { getDatabaseConnection, getDb, privateSites } from "@/platform/db";
import { AppError, newId, normalizeHttpUrl } from "@/shared/kernel";

import type { PrivateSiteRecord, XSite } from "./types";

export type { PrivateSiteRecord, XSite };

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
  sortOrder: z.coerce.number().int("排序值必须为整数").min(-1_000_000).max(10_000_000).default(0),
  isActive: z.boolean().default(true),
});

export type PrivateSiteInput = z.infer<typeof privateSiteInputSchema>;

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

function mapRow(row: typeof privateSites.$inferSelect): PrivateSiteRecord {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    description: row.description,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** 公开读取独立导航页所有已启用站点 */
export function listPublicPrivateSitesRecord(): XSite[] {
  const rows = getDb()
    .select()
    .from(privateSites)
    .where(eq(privateSites.isActive, true))
    .orderBy(asc(privateSites.sortOrder), desc(privateSites.id))
    .all();

  return rows.map((row) => ({
    name: row.name,
    url: row.url,
    description: row.description,
  }));
}

/** 管理端读取独立导航站点列表（支持关键词过滤） */
export function listAdminPrivateSitesRecord(search?: string): PrivateSiteRecord[] {
  const rows = getDb()
    .select()
    .from(privateSites)
    .orderBy(asc(privateSites.sortOrder), desc(privateSites.id))
    .all();

  const keyword = search?.trim().toLowerCase() ?? "";
  const filtered = keyword
    ? rows.filter(
        (row) =>
          row.name.toLowerCase().includes(keyword) ||
          row.url.toLowerCase().includes(keyword) ||
          row.description.toLowerCase().includes(keyword),
      )
    : rows;

  return filtered.map(mapRow);
}

/** 新建或更新单条独立导航站点 */
export function savePrivateSiteRecord(input: PrivateSiteInput, id?: string): PrivateSiteRecord {
  const db = getDb();
  const normalized = normalizeHttpUrl(input.url);
  const now = Date.now();

  const conflict = db
    .select({ id: privateSites.id })
    .from(privateSites)
    .where(eq(privateSites.url, normalized.url))
    .get();
  if (conflict && conflict.id !== id) {
    throw new AppError("CONFLICT", "该网址已存在于独立导航列表中", 409);
  }

  if (id) {
    const existing = db.select().from(privateSites).where(eq(privateSites.id, id)).get();
    if (!existing) {
      throw new AppError("NOT_FOUND", "独立站点不存在", 404);
    }
    db.update(privateSites)
      .set({
        name: input.name,
        url: normalized.url,
        description: input.description,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
        updatedAt: now,
      })
      .where(eq(privateSites.id, id))
      .run();
    const updated = db.select().from(privateSites).where(eq(privateSites.id, id)).get()!;
    return mapRow(updated);
  }

  const nextId = newId();
  db.insert(privateSites)
    .values({
      id: nextId,
      name: input.name,
      url: normalized.url,
      description: input.description,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const created = db.select().from(privateSites).where(eq(privateSites.id, nextId)).get()!;
  return mapRow(created);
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

export function deletePrivateSiteRecord(id: string): void {
  const result = getDb().delete(privateSites).where(eq(privateSites.id, id)).run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "独立站点不存在", 404);
  }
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
