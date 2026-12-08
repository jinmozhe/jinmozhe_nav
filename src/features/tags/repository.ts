import "server-only";

import { asc, eq, sql } from "drizzle-orm";

import { getDb, siteTags, tags } from "@/platform/db";
import { AppError, newId } from "@/shared/kernel";

import type { TagInput } from "./validators";

export type TagRecord = typeof tags.$inferSelect;

export type TagWithCount = TagRecord & {
  siteCount: number;
};

export function listAllTags(): TagWithCount[] {
  const db = getDb();
  const rows = db.select().from(tags).orderBy(asc(tags.sortOrder), asc(tags.name)).all();
  const counts = db
    .select({
      tagId: siteTags.tagId,
      total: sql<number>`count(*)`,
    })
    .from(siteTags)
    .groupBy(siteTags.tagId)
    .all();
  const countMap = new Map<string, number>();
  for (const row of counts) {
    countMap.set(row.tagId, row.total);
  }
  return rows.map((item) => ({
    ...item,
    siteCount: countMap.get(item.id) ?? 0,
  }));
}

export function listActiveTags(): TagRecord[] {
  return getDb()
    .select()
    .from(tags)
    .where(eq(tags.isActive, true))
    .orderBy(asc(tags.sortOrder), asc(tags.name))
    .all();
}

export function findTagById(id: string): TagRecord | undefined {
  return getDb().select().from(tags).where(eq(tags.id, id)).get();
}

export function findTagByLowerName(name: string): TagRecord | undefined {
  return getDb()
    .select()
    .from(tags)
    .where(sql`lower(${tags.name}) = lower(${name})`)
    .get();
}

export function createTagRecord(input: TagInput): TagRecord {
  const db = getDb();
  const now = Date.now();
  const id = newId();
  db.insert(tags)
    .values({
      id,
      name: input.name,
      description: input.description,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return findTagById(id)!;
}

export function updateTagRecord(id: string, input: TagInput): TagRecord {
  const result = getDb()
    .update(tags)
    .set({
      name: input.name,
      description: input.description,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      updatedAt: Date.now(),
    })
    .where(eq(tags.id, id))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "标签不存在", 404);
  }
  return findTagById(id)!;
}

export function toggleTagActiveRecord(id: string, isActive: boolean): void {
  const result = getDb()
    .update(tags)
    .set({ isActive, updatedAt: Date.now() })
    .where(eq(tags.id, id))
    .run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "标签不存在", 404);
  }
}

export function deleteTagRecord(id: string): void {
  const result = getDb().delete(tags).where(eq(tags.id, id)).run();
  if (result.changes === 0) {
    throw new AppError("NOT_FOUND", "标签不存在", 404);
  }
}
