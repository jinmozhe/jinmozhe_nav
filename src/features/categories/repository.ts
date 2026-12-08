import "server-only";

import { asc, eq, sql } from "drizzle-orm";

import { categories, getDb, sites } from "@/platform/db";
import { AppError, newId } from "@/shared/kernel";

import type { CategoryInput } from "./validators";

export type CategoryRecord = typeof categories.$inferSelect;

export type CategoryWithCount = CategoryRecord & {
  siteCount: number;
};

export function listAllCategories(): CategoryWithCount[] {
  const db = getDb();
  const rows = db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)).all();
  const counts = db
    .select({
      categoryId: sites.categoryId,
      total: sql<number>`count(*)`,
    })
    .from(sites)
    .groupBy(sites.categoryId)
    .all();
  const countMap = new Map<string, number>();
  for (const row of counts) {
    if (row.categoryId) countMap.set(row.categoryId, row.total);
  }
  return rows.map((item) => ({
    ...item,
    siteCount: countMap.get(item.id) ?? 0,
  }));
}

export function listVisibleCategories(isAuthenticated: boolean): CategoryRecord[] {
  const rows = getDb()
    .select()
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(asc(categories.sortOrder), asc(categories.name))
    .all();
  if (isAuthenticated) return rows;
  return rows.filter((item) => !item.requiresLogin);
}

export function findCategoryById(id: string): CategoryRecord | undefined {
  return getDb().select().from(categories).where(eq(categories.id, id)).get();
}

export function findCategoryByLowerName(name: string): CategoryRecord | undefined {
  return getDb()
    .select()
    .from(categories)
    .where(sql`lower(${categories.name}) = lower(${name})`)
    .get();
}

export function createCategoryRecord(input: CategoryInput): CategoryRecord {
  const db = getDb();
  const now = Date.now();
  const id = newId();
  db.insert(categories)
    .values({
      id,
      name: input.name,
      iconKey: input.iconKey,
      description: input.description,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      requiresLogin: input.requiresLogin,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return findCategoryById(id)!;
}

export function updateCategoryRecord(id: string, input: CategoryInput): CategoryRecord {
  const db = getDb();
  const now = Date.now();
  const result = db
    .update(categories)
    .set({
      name: input.name,
      iconKey: input.iconKey,
      description: input.description,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      requiresLogin: input.requiresLogin,
      updatedAt: now,
    })
    .where(eq(categories.id, id))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "分类不存在", 404);
  }
  return findCategoryById(id)!;
}

export function toggleCategoryActiveRecord(id: string, isActive: boolean): void {
  const result = getDb()
    .update(categories)
    .set({ isActive, updatedAt: Date.now() })
    .where(eq(categories.id, id))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "分类不存在", 404);
  }
}

export function deleteCategoryRecord(id: string): void {
  const db = getDb();
  const referenced = db
    .select({ total: sql<number>`count(*)` })
    .from(sites)
    .where(eq(sites.categoryId, id))
    .get();
  if ((referenced?.total ?? 0) > 0) {
    throw new AppError("CONFLICT", "该分类下仍有站点（含回收站），请先迁移或清除站点后再删除", 409);
  }
  const result = db.delete(categories).where(eq(categories.id, id)).run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "分类不存在", 404);
  }
}
