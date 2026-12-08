import "server-only";

import { requireAdminSession } from "@/features/auth";
import { AppError } from "@/shared/kernel";

import {
  createCategoryRecord,
  deleteCategoryRecord,
  findCategoryById,
  findCategoryByLowerName,
  listAllCategories,
  listVisibleCategories,
  toggleCategoryActiveRecord,
  updateCategoryRecord,
  type CategoryRecord,
  type CategoryWithCount,
} from "./repository";
import { categoryInputSchema } from "./validators";

export type { CategoryRecord, CategoryWithCount };

export function getPublicCategories(isAuthenticated: boolean): CategoryRecord[] {
  return listVisibleCategories(isAuthenticated);
}

export async function getAdminCategories(): Promise<CategoryWithCount[]> {
  await requireAdminSession();
  return listAllCategories();
}

export async function saveCategory(rawInput: unknown, id?: string): Promise<CategoryRecord> {
  await requireAdminSession();
  const parsed = categoryInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "分类输入有误", 400);
  }
  const data = parsed.data;
  const duplicate = findCategoryByLowerName(data.name);
  if (duplicate && duplicate.id !== id) {
    throw new AppError("CONFLICT", `分类“${data.name}”已存在`, 409);
  }
  if (id) {
    return updateCategoryRecord(id, data);
  }
  return createCategoryRecord(data);
}

export async function setCategoryActive(id: string, isActive: boolean): Promise<void> {
  await requireAdminSession();
  toggleCategoryActiveRecord(id, isActive);
}

export async function removeCategory(id: string): Promise<void> {
  await requireAdminSession();
  const existing = findCategoryById(id);
  if (!existing) {
    throw new AppError("NOT_FOUND", "分类不存在", 404);
  }
  deleteCategoryRecord(id);
}
