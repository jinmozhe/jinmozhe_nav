import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { getConfig } from "@/platform/config";
import { AppError } from "@/shared/kernel";

import { hashPassword, verifyPassword } from "./password";
import {
  checkAndIncrementRateLimit,
  clearRateLimit,
  createSession,
  deleteOtherSessions,
  deleteSessionById,
  deleteSessionByTokenHash,
  findValidSessionByTokenHash,
  getAdminAccount,
  listActiveSessions,
  updateAdminPasswordAndBumpVersion,
  upsertAdminAccount,
} from "./repository";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;

export function getSessionCookieName(): string {
  return getConfig().isProduction ? "__Host-nav_soman_session" : "nav_soman_session";
}

function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function summarizeUserAgent(raw: string | null): string {
  if (!raw) return "未知设备";
  const text = raw.slice(0, 180);
  if (text.includes("Edg/")) return "Edge 浏览器";
  if (text.includes("Chrome/")) return "Chrome 浏览器";
  if (text.includes("Firefox/")) return "Firefox 浏览器";
  if (text.includes("Safari/")) return "Safari 浏览器";
  return text.slice(0, 60);
}

async function getClientMetadata(): Promise<{ ipAddress: string; userAgent: string }> {
  const headerStore = await headers();
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = headerStore.get("x-real-ip")?.trim();
  const ipAddress = realIp || forwarded || "127.0.0.1";
  const userAgent = summarizeUserAgent(headerStore.get("user-agent"));
  return { ipAddress, userAgent };
}

export type ActiveAdminSession = Readonly<{
  sessionId: string;
  username: string;
  expiresAt: number;
}>;

/** 获取当前管理员登录会话；未登录或失效时返回 null */
export async function getAdminSession(): Promise<ActiveAdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(getSessionCookieName())?.value;
  if (!token) return null;

  const matched = findValidSessionByTokenHash(hashToken(token));
  if (!matched) return null;

  return {
    sessionId: matched.session.id,
    username: matched.admin.username,
    expiresAt: matched.session.expiresAt,
  };
}

/** Server Action / API 路由鉴权校验，未登录抛出 401 */
export async function requireAdminSession(): Promise<ActiveAdminSession> {
  const session = await getAdminSession();
  if (!session) {
    throw new AppError("AUTH_REQUIRED", "登录状态已失效，请重新登录", 401);
  }
  return session;
}

/** 管理子页面鉴权，未登录重定向至隐藏登录入口 /soman */
export async function requireAdminPage(): Promise<ActiveAdminSession> {
  const session = await getAdminSession();
  if (!session) {
    redirect("/soman");
  }
  return session;
}

export async function loginAdmin(username: string, password: string): Promise<void> {
  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    throw new AppError("INVALID_INPUT", "请输入用户名和密码", 400);
  }

  const { ipAddress, userAgent } = await getClientMetadata();
  const rateKey = `soman-login:${ipAddress}`;
  const limit = checkAndIncrementRateLimit(rateKey, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS);
  if (!limit.allowed) {
    throw new AppError("RATE_LIMITED", `尝试次数过多，请 ${limit.retryAfterSeconds} 秒后再试`, 429);
  }

  const admin = getAdminAccount();
  if (!admin || admin.username !== cleanUser || !verifyPassword(password, admin.passwordHash)) {
    throw new AppError("INVALID_CREDENTIALS", "用户名或密码不正确", 401);
  }

  clearRateLimit(rateKey);

  const rawToken = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  createSession({
    tokenHash: hashToken(rawToken),
    sessionVersion: admin.sessionVersion,
    ipAddress,
    userAgent,
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(getSessionCookieName(), rawToken, {
    httpOnly: true,
    secure: getConfig().isProduction,
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function logoutAdmin(): Promise<void> {
  const cookieStore = await cookies();
  const cookieName = getSessionCookieName();
  const token = cookieStore.get(cookieName)?.value;
  if (token) {
    deleteSessionByTokenHash(hashToken(token));
  }
  cookieStore.delete({
    name: cookieName,
    path: "/",
  });
}

export async function changeAdminPassword(currentPassword: string, newPassword: string): Promise<void> {
  await requireAdminSession();
  if (newPassword.length < 6 || newPassword.length > 128) {
    throw new AppError("INVALID_INPUT", "新密码长度必须为 6 至 128 个字符", 400);
  }
  const admin = getAdminAccount();
  if (!admin || !verifyPassword(currentPassword, admin.passwordHash)) {
    throw new AppError("INVALID_CREDENTIALS", "当前密码验证失败", 400);
  }
  updateAdminPasswordAndBumpVersion(hashPassword(newPassword));
  const cookieStore = await cookies();
  cookieStore.delete({ name: getSessionCookieName(), path: "/" });
}

export async function getAdminSessionsOverview() {
  const current = await requireAdminSession();
  const sessions = listActiveSessions();
  return sessions.map((item) => ({
    id: item.id,
    ipAddress: item.ipAddress,
    userAgent: item.userAgent,
    createdAt: item.createdAt,
    lastSeenAt: item.lastSeenAt,
    expiresAt: item.expiresAt,
    isCurrent: item.id === current.sessionId,
  }));
}

export async function revokeAdminSessionById(sessionId: string): Promise<void> {
  const current = await requireAdminSession();
  if (sessionId === current.sessionId) {
    throw new AppError("INVALID_INPUT", "请使用退出登录操作结束当前会话", 400);
  }
  deleteSessionById(sessionId);
}

export async function revokeOtherAdminSessions(): Promise<number> {
  const current = await requireAdminSession();
  return deleteOtherSessions(current.sessionId);
}

export function initializeAdminAccount(username: string, password: string): void {
  const cleanUser = username.trim();
  if (!cleanUser) throw new Error("管理员用户名不能为空");
  if (password.length < 6 || password.length > 128) {
    throw new Error("管理员密码长度必须在 6 至 128 个字符之间");
  }
  upsertAdminAccount({
    username: cleanUser,
    passwordHash: hashPassword(password),
  });
}
