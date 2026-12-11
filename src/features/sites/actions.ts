"use server";

import { revalidatePath } from "next/cache";

import { getErrorMessage, type ActionState } from "@/shared/kernel";

import {
  deleteAdminPrivateSite,
  deleteAdminPrivateTag,
  importAdminPrivateSitesJson,
  moveSitesToTrash,
  purgeSitesFromTrash,
  removeAdminPrivateSiteAccount,
  removeAdminSiteAccount,
  restoreSitesFromTrash,
  saveAdminPrivateSite,
  saveAdminPrivateSiteAccount,
  saveAdminPrivateTag,
  saveAdminSite,
  saveAdminSiteAccount,
  toggleAdminPrivateSite,
  toggleAdminPrivateSiteAccount,
  toggleAdminPrivateTag,
  toggleAdminSiteAccount,
  toggleAdminSiteFlag,
} from "./service";

function revalidateAllSiteViews(): void {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/top");
  revalidatePath("/soman");
  revalidatePath("/soman/sites");
  revalidatePath("/soman/private");
  revalidatePath("/soman/trash");
  revalidatePath("/soman/categories");
  revalidatePath("/soman/tags");
}

export async function saveSiteAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim() || undefined;
  const tagIds = formData
    .getAll("tagIds")
    .map((entry) => String(entry).trim())
    .filter(Boolean);
  const logoEntry = formData.get("logo");
  const logoFile = logoEntry instanceof File && logoEntry.size > 0 ? logoEntry : null;
  const removeLogo = formData.get("removeLogo") === "true";

  try {
    await saveAdminSite(
      {
        name: String(formData.get("name") ?? ""),
        url: String(formData.get("url") ?? ""),
        description: String(formData.get("description") ?? ""),
        categoryId: String(formData.get("categoryId") ?? ""),
        tagIds,
        logoKey: String(formData.get("logoKey") ?? ""),
        sortOrder: formData.get("sortOrder") ?? 1_000_000,
        isPublished: formData.get("isPublished") === "on" || formData.get("isPublished") === "true",
        isPinned: formData.get("isPinned") === "on" || formData.get("isPinned") === "true",
      },
      {
        ...(id ? { id } : {}),
        logoFile,
        removeLogo,
      },
    );
    revalidateAllSiteViews();
    return { ok: true, message: id ? "站点已更新" : "站点已保存" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function toggleSiteFlagAction(
  id: string,
  field: "isPublished" | "isPinned",
  value: boolean,
): Promise<ActionState> {
  try {
    await toggleAdminSiteFlag(id, field, value);
    revalidateAllSiteViews();
    return { ok: true, message: "状态已更新" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function trashSitesAction(ids: string[]): Promise<ActionState> {
  try {
    const count = await moveSitesToTrash(ids);
    revalidateAllSiteViews();
    return { ok: true, message: `已将 ${count} 个站点移入回收站` };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function restoreSitesAction(ids: string[]): Promise<ActionState> {
  try {
    const count = await restoreSitesFromTrash(ids);
    revalidateAllSiteViews();
    return { ok: true, message: `已恢复 ${count} 个站点` };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function purgeSitesAction(ids: string[]): Promise<ActionState> {
  try {
    const count = await purgeSitesFromTrash(ids);
    revalidateAllSiteViews();
    return { ok: true, message: `已永久删除 ${count} 个站点` };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function saveAccountAction(
  siteId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const accountId = String(formData.get("accountId") ?? "").trim() || undefined;
  try {
    await saveAdminSiteAccount(
      siteId,
      {
        email: String(formData.get("email") ?? ""),
        username: String(formData.get("username") ?? ""),
        password: String(formData.get("password") ?? ""),
        notes: String(formData.get("notes") ?? ""),
        sortOrder: formData.get("sortOrder") ?? 0,
        isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
      },
      accountId,
    );
    revalidateAllSiteViews();
    return { ok: true, message: accountId ? "账号已更新" : "账号已添加" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function toggleAccountAction(siteId: string, accountId: string, isActive: boolean): Promise<ActionState> {
  try {
    await toggleAdminSiteAccount(siteId, accountId, isActive);
    revalidateAllSiteViews();
    return { ok: true, message: isActive ? "账号已启用" : "账号已停用" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function deleteAccountAction(siteId: string, accountId: string): Promise<ActionState> {
  try {
    await removeAdminSiteAccount(siteId, accountId);
    revalidateAllSiteViews();
    return { ok: true, message: "账号已删除" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function savePrivateSiteAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim() || undefined;
  const tagIds = formData
    .getAll("tagIds")
    .map((entry) => String(entry).trim())
    .filter(Boolean);
  const logoEntry = formData.get("logo");
  const logoFile = logoEntry instanceof File && logoEntry.size > 0 ? logoEntry : null;
  const removeLogo = formData.get("removeLogo") === "true";

  try {
    await saveAdminPrivateSite(
      {
        name: String(formData.get("name") ?? ""),
        url: String(formData.get("url") ?? ""),
        description: String(formData.get("description") ?? ""),
        logoKey: String(formData.get("logoKey") ?? ""),
        tagIds,
        sortOrder: formData.get("sortOrder") ?? 0,
        isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
      },
      {
        ...(id ? { id } : {}),
        logoFile,
        removeLogo,
      },
    );
    revalidateAllSiteViews();
    return { ok: true, message: id ? "独立站点已更新" : "独立站点已添加" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function togglePrivateSiteAction(id: string, isActive: boolean): Promise<ActionState> {
  try {
    await toggleAdminPrivateSite(id, isActive);
    revalidateAllSiteViews();
    return { ok: true, message: isActive ? "已启用" : "已停用" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function deletePrivateSiteAction(id: string): Promise<ActionState> {
  try {
    await deleteAdminPrivateSite(id);
    revalidateAllSiteViews();
    return { ok: true, message: "已删除独立站点" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function importPrivateSitesAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  try {
    const rawJson = String(formData.get("jsonPayload") ?? "");
    const { imported, skipped } = await importAdminPrivateSitesJson(rawJson);
    revalidateAllSiteViews();
    return {
      ok: true,
      message: `批量导入完成：新增 ${imported} 条${skipped > 0 ? `，跳过重复 ${skipped} 条` : ""}`,
    };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function savePrivateAccountAction(
  privateSiteId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const accountId = String(formData.get("accountId") ?? "").trim() || undefined;
  try {
    await saveAdminPrivateSiteAccount(
      privateSiteId,
      {
        email: String(formData.get("email") ?? ""),
        username: String(formData.get("username") ?? ""),
        password: String(formData.get("password") ?? ""),
        notes: String(formData.get("notes") ?? ""),
        sortOrder: formData.get("sortOrder") ?? 0,
        isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
      },
      accountId,
    );
    revalidateAllSiteViews();
    return { ok: true, message: accountId ? "账号已更新" : "账号已添加" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function togglePrivateAccountAction(
  privateSiteId: string,
  accountId: string,
  isActive: boolean,
): Promise<ActionState> {
  try {
    await toggleAdminPrivateSiteAccount(privateSiteId, accountId, isActive);
    revalidateAllSiteViews();
    return { ok: true, message: isActive ? "账号已启用" : "账号已停用" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function deletePrivateAccountAction(privateSiteId: string, accountId: string): Promise<ActionState> {
  try {
    await removeAdminPrivateSiteAccount(privateSiteId, accountId);
    revalidateAllSiteViews();
    return { ok: true, message: "账号已删除" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function savePrivateTagAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim() || undefined;
  try {
    await saveAdminPrivateTag(
      {
        name: String(formData.get("name") ?? ""),
        sortOrder: formData.get("sortOrder") ?? 0,
        isActive: formData.get("isActive") === "on" || formData.get("isActive") === "true",
      },
      id,
    );
    revalidateAllSiteViews();
    return { ok: true, message: id ? "独立标签已更新" : "独立标签已添加" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function togglePrivateTagAction(id: string, isActive: boolean): Promise<ActionState> {
  try {
    await toggleAdminPrivateTag(id, isActive);
    revalidateAllSiteViews();
    return { ok: true, message: isActive ? "标签已启用" : "标签已停用" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function deletePrivateTagAction(id: string): Promise<ActionState> {
  try {
    await deleteAdminPrivateTag(id);
    revalidateAllSiteViews();
    return { ok: true, message: "独立标签已删除" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}
