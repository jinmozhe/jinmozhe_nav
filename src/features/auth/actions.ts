"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { getErrorMessage, type ActionState } from "@/shared/kernel";

import {
  changeAdminPassword,
  loginAdmin,
  logoutAdmin,
  revokeAdminSessionById,
  revokeOtherAdminSessions,
} from "./service";

export async function loginAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  try {
    await loginAdmin(username, password);
  } catch (error) {
    return { ok: false, error: getErrorMessage(error, "登录失败") };
  }
  revalidatePath("/", "layout");
  redirect("/soman");
}

export async function logoutAction(): Promise<void> {
  await logoutAdmin();
  revalidatePath("/", "layout");
  redirect("/soman");
}

export async function changePasswordAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (newPassword !== confirmPassword) {
    return { ok: false, error: "两次输入的新密码不一致" };
  }
  try {
    await changeAdminPassword(currentPassword, newPassword);
  } catch (error) {
    return { ok: false, error: getErrorMessage(error, "修改密码失败") };
  }
  redirect("/soman");
}

export async function revokeSessionAction(sessionId: string): Promise<ActionState> {
  try {
    await revokeAdminSessionById(sessionId);
    revalidatePath("/soman/settings");
    return { ok: true, message: "已注销该设备会话" };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

export async function revokeOtherSessionsAction(): Promise<ActionState> {
  try {
    const count = await revokeOtherAdminSessions();
    revalidatePath("/soman/settings");
    return { ok: true, message: `已清理 ${count} 个其他设备会话` };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}
