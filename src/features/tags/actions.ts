"use server";

import { revalidatePath } from "next/cache";

import { getErrorMessage, type ActionState } from "@/shared/kernel";

import { removeTag, saveTag, setTagActive } from "./service";

function parseTagForm(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    sortOrder: formData.get("sortOrder") ?? 0,
    isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
  };
}

function revalidateNavViews(): void {
  revalidatePath("/");
  revalidatePath("/top");
  revalidatePath("/soman");
  revalidatePath("/soman/tags");
  revalidatePath("/soman/sites");
}

export async function saveTagAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim() || undefined;
  try {
    await saveTag(parseTagForm(formData), id);
    revalidateNavViews();
    return { ok: true, message: id ? "标签已更新" : "标签已创建" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function toggleTagAction(id: string, nextActive: boolean): Promise<ActionState> {
  try {
    await setTagActive(id, nextActive);
    revalidateNavViews();
    return { ok: true, message: nextActive ? "标签已启用" : "标签已停用" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function deleteTagAction(id: string): Promise<ActionState> {
  try {
    await removeTag(id);
    revalidateNavViews();
    return { ok: true, message: "标签已删除" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}
