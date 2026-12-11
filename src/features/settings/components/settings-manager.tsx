"use client";

import { KeyRound, Shield, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";

import { changePasswordAction, revokeOtherSessionsAction, revokeSessionAction } from "@/features/auth/actions";
import { updateSiteSettingsAction } from "../actions";
import type { SiteProfile } from "../types";

type SessionItem = {
  id: string;
  ipAddress: string;
  userAgent: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  isCurrent: boolean;
};

export function SettingsManager({
  profile,
  sessions,
}: {
  profile: SiteProfile;
  sessions: SessionItem[];
}) {
  const [removeLogo, setRemoveLogo] = useState(false);
  const [siteState, siteAction, sitePending] = useActionState(updateSiteSettingsAction, undefined);
  const [pwdState, pwdAction, pwdPending] = useActionState(changePasswordAction, undefined);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  async function handleRevokeOne(id: string) {
    const res = await revokeSessionAction(id);
    setSessionNotice(res.ok ? (res.message ?? "已注销") : res.error);
  }

  async function handleRevokeOthers() {
    const res = await revokeOtherSessionsAction();
    setSessionNotice(res.ok ? (res.message ?? "已清理其他设备") : res.error);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-xl border border-[#e7e7eb] bg-white p-5">
        <h2 className="text-base font-bold">站点资料设置</h2>
        <p className="mt-1 text-xs text-[#64646c]">控制公开前台的名称、SEO 元信息及顶部品牌图标</p>

        <form action={siteAction} className="mt-4 grid gap-4 text-xs">
          <input type="hidden" name="removeLogo" value={String(removeLogo)} />

          <div className="grid gap-1.5">
            <label className="font-medium">站点名称</label>
            <input
              name="siteName"
              required
              defaultValue={profile.siteName}
              className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
            />
          </div>

          <div className="grid gap-1.5">
            <label className="font-medium">浏览器标题</label>
            <input
              name="siteTitle"
              required
              defaultValue={profile.siteTitle}
              className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
            />
          </div>

          <div className="grid gap-1.5">
            <label className="font-medium">站点描述</label>
            <textarea
              name="siteDescription"
              rows={3}
              defaultValue={profile.siteDescription}
              className="rounded-md border border-[#e7e7eb] p-2.5 outline-none focus:border-[#b9471c]"
            />
          </div>

          <div className="grid gap-1.5">
            <label className="font-medium">SEO 关键词</label>
            <input
              name="siteKeywords"
              defaultValue={profile.siteKeywords}
              className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
            />
          </div>

          <div className="grid gap-1.5">
            <label className="font-medium">页脚版权后缀</label>
            <input
              name="footerCopyright"
              maxLength={120}
              defaultValue={profile.footerCopyright}
              placeholder="如：个人收藏与常用工具索引（留空仅显示站点名称）"
              className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
            />
          </div>

          <div className="grid gap-1.5">
            <label className="font-medium">独立导航页路径后缀（默认 x，留空表示关闭）</label>
            <div className="flex items-center gap-1.5">
              <span className="text-[#64646c]">/</span>
              <input
                name="privateNavSlug"
                maxLength={64}
                defaultValue={profile.privateNavSlug}
                placeholder="x"
                className="h-9 flex-1 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
              />
            </div>
            <p className="text-[11px] text-[#64646c]">
              仅支持字母、数字、下划线或连字符，避开 top、soman、login、admin、api 等保留路径。
            </p>
          </div>

          <div className="grid gap-1.5">
            <label className="font-medium">站点品牌 LOGO（JPEG / PNG / WebP / ICO，最大 2 MiB）</label>
            {profile.siteLogoKey && !removeLogo ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/logos/${encodeURIComponent(profile.siteLogoKey)}/64`}
                  alt="站点 LOGO"
                  className="size-12 rounded border border-[#e7e7eb] object-contain p-1"
                />
                <button
                  type="button"
                  onClick={() => setRemoveLogo(true)}
                  className="rounded border border-red-200 px-2.5 py-1 text-red-600"
                >
                  移除自定义 LOGO（恢复内置默认）
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo.svg"
                  alt="内置默认 LOGO"
                  className="size-12 rounded border border-[#e7e7eb] object-contain p-1"
                />
                <span className="text-[11px] text-[#64646c]">当前使用内置默认 LOGO，上传新图片可覆盖</span>
              </div>
            )}
            <input
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp,image/x-icon,image/vnd.microsoft.icon,.ico"
              className="text-xs"
            />
          </div>

          {siteState ? (
            <p
              className={`rounded px-3 py-2 ${
                siteState.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
              }`}
            >
              {siteState.ok ? siteState.message : siteState.error}
            </p>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sitePending}
              className="h-9 rounded-md bg-[#b9471c] px-5 font-medium text-white disabled:opacity-60"
            >
              {sitePending ? "保存中..." : "保存站点资料"}
            </button>
          </div>
        </form>
      </section>

      <div className="grid gap-6">
        <section className="rounded-xl border border-[#e7e7eb] bg-white p-5">
          <div className="flex items-center gap-2">
            <KeyRound size={17} className="text-[#b9471c]" />
            <h2 className="text-base font-bold">修改管理员密码</h2>
          </div>
          <p className="mt-1 text-xs text-[#64646c]">修改密码后，所有设备上的当前登录会话将立即失效</p>

          <form action={pwdAction} className="mt-4 grid gap-3 text-xs">
            <div className="grid gap-1">
              <label className="font-medium">当前密码</label>
              <input
                name="currentPassword"
                type="password"
                required
                className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
              />
            </div>
            <div className="grid gap-1">
              <label className="font-medium">新密码（6 至 128 个字符）</label>
              <input
                name="newPassword"
                type="password"
                required
                minLength={6}
                maxLength={128}
                className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
              />
            </div>
            <div className="grid gap-1">
              <label className="font-medium">确认新密码</label>
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={6}
                maxLength={128}
                className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
              />
            </div>
            {pwdState && !pwdState.ok ? (
              <p className="rounded bg-red-50 px-3 py-2 text-red-700">{pwdState.error}</p>
            ) : null}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pwdPending}
                className="h-9 rounded-md border border-[#b9471c] px-4 font-medium text-[#b9471c] hover:bg-[#fff2eb] disabled:opacity-60"
              >
                {pwdPending ? "正在更新..." : "更新密码并重新登录"}
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-xl border border-[#e7e7eb] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield size={17} className="text-[#b9471c]" />
              <h2 className="text-base font-bold">活跃会话 ({sessions.length})</h2>
            </div>
            {sessions.length > 1 ? (
              <button
                type="button"
                onClick={() => void handleRevokeOthers()}
                className="rounded border border-[#e7e7eb] px-2.5 py-1 text-xs text-red-600 hover:bg-red-50"
              >
                注销其他全部会话
              </button>
            ) : null}
          </div>

          {sessionNotice ? (
            <p className="mt-2 rounded bg-slate-100 px-3 py-1.5 text-xs text-slate-700">{sessionNotice}</p>
          ) : null}

          <div className="mt-3 grid gap-2">
            {sessions.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#e7e7eb] p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium">
                    <span>{item.userAgent}</span>
                    {item.isCurrent ? (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                        当前设备
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#64646c]">
                    IP：{item.ipAddress} · 最近活跃：{new Date(item.lastSeenAt).toLocaleString("zh-CN")}
                  </div>
                </div>
                {!item.isCurrent ? (
                  <button
                    type="button"
                    onClick={() => void handleRevokeOne(item.id)}
                    className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={12} /> 注销
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
