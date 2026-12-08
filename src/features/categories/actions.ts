"use server";

import { revalidatePath } from "next/cache";

import { getErrorMessage, type ActionState } from "@/shared/kernel";

import { removeCategory, saveCategory, setCategoryActive } from "./service";

function parseCategoryForm(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    iconKey: String(formData.get("iconKey") ?? ""),
    description: String(formData.get("description") ?? ""),
    sortOrder: formData.get("sortOrder") ?? 0,
    isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
    requiresLogin: formData.get("requiresLogin") === "on" || formData.get("requiresLogin") === "true",
  };
}

function revalidateNavViews(): void {
  revalidatePath("/");
  revalidatePath("/top");
  revalidatePath("/soman");
  revalidatePath("/soman/categories");
  revalidatePath("/soman/sites");
}

export async function saveCategoryAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim() || undefined;
  try {
    await saveCategory(parseCategoryForm(formData), id);
    revalidateNavViews();
    return { ok: true, message: id ? "分类已更新" : "分类已创建" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function toggleCategoryAction(id: string, nextActive: boolean): Promise<ActionState> {
  try {
    await setCategoryActive(id, nextActive);
    revalidateNavViews();
    return { ok: true, message: nextActive ? "分类已启用" : "分类已停用" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function deleteCategoryAction(id: string): Promise<ActionState> {
  try {
    await removeCategory(id);
    revalidateNavViews();
    return { ok: true, message: "分类已删除" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}
