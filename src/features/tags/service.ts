import "server-only";

import { requireAdminSession } from "@/features/auth";
import { AppError } from "@/shared/kernel";

import {
  createTagRecord,
  deleteTagRecord,
  findTagById,
  findTagByLowerName,
  listActiveTags,
  listAllTags,
  toggleTagActiveRecord,
  updateTagRecord,
  type TagRecord,
  type TagWithCount,
} from "./repository";
import { tagInputSchema } from "./validators";

export type { TagRecord, TagWithCount };

export function getPublicTags(): TagRecord[] {
  return listActiveTags();
}

export async function getAdminTags(): Promise<TagWithCount[]> {
  await requireAdminSession();
  return listAllTags();
}

export async function saveTag(rawInput: unknown, id?: string): Promise<TagRecord> {
  await requireAdminSession();
  const parsed = tagInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "标签输入有误", 400);
  }
  const data = parsed.data;
  const duplicate = findTagByLowerName(data.name);
  if (duplicate && duplicate.id !== id) {
    throw new AppError("CONFLICT", `标签“${data.name}”已存在`, 409);
  }
  if (id) {
    return updateTagRecord(id, data);
  }
  return createTagRecord(data);
}

export async function setTagActive(id: string, isActive: boolean): Promise<void> {
  await requireAdminSession();
  toggleTagActiveRecord(id, isActive);
}

export async function removeTag(id: string): Promise<void> {
  await requireAdminSession();
  const existing = findTagById(id);
  if (!existing) {
    throw new AppError("NOT_FOUND", "标签不存在", 404);
  }
  deleteTagRecord(id);
}
