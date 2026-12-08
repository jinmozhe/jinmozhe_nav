"use server";

import { revalidatePath } from "next/cache";

import { getErrorMessage, type ActionState } from "@/shared/kernel";

import { updatePrivateNavSlug, updateSiteSettings } from "./service";

export async function updateSiteSettingsAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const logoEntry = formData.get("logo");
  const logoFile = logoEntry instanceof File && logoEntry.size > 0 ? logoEntry : null;
  const removeLogo = formData.get("removeLogo") === "true";

  try {
    await updateSiteSettings(
      {
        siteName: String(formData.get("siteName") ?? ""),
        siteTitle: String(formData.get("siteTitle") ?? ""),
        siteDescription: String(formData.get("siteDescription") ?? ""),
        siteKeywords: String(formData.get("siteKeywords") ?? ""),
        footerCopyright: String(formData.get("footerCopyright") ?? ""),
        privateNavSlug: String(formData.get("privateNavSlug") ?? "x"),
      },
      logoFile,
      removeLogo,
    );
    revalidatePath("/", "layout");
    revalidatePath("/soman");
    revalidatePath("/soman/private");
    revalidatePath("/soman/settings");
    return { ok: true, message: "站点设置已保存" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function updatePrivateNavSlugAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const saved = await updatePrivateNavSlug(String(formData.get("privateNavSlug") ?? ""));
    revalidatePath("/", "layout");
    revalidatePath("/soman");
    revalidatePath("/soman/private");
    revalidatePath("/soman/settings");
    return {
      ok: true,
      message: saved.privateNavSlug ? `独立页路径已更新为 /${saved.privateNavSlug}` : "已关闭独立导航页访问",
    };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}
