import { Compass, FolderKanban, Globe, KeyRound, Lock, Pin, Tags, Trash2 } from "lucide-react";
import Link from "next/link";

import { getAdminSession } from "@/features/auth";
import { SomanLoginView } from "@/features/auth/components/soman-login";
import { SomanShell } from "@/features/auth/components/soman-shell";
import { getPublicSiteSettings } from "@/features/settings";
import { getAdminOverview } from "@/features/sites";

export const dynamic = "force-dynamic";

export default async function SomanHomePage() {
  const session = await getAdminSession();
  if (!session) {
    return <SomanLoginView />;
  }

  const [settings, stats] = await Promise.all([getPublicSiteSettings(), getAdminOverview()]);

  const cards = [
    { label: "正常站点总数", value: stats.totalSites, hint: `已发布 ${stats.publishedSites}`, href: "/soman/sites", icon: Globe },
    { label: "置顶站点", value: stats.pinnedSites, hint: "在 /top 展示", href: "/soman/sites?status=pinned", icon: Pin },
    { label: "一级分类", value: stats.totalCategories, hint: `仅登录可见 ${stats.hiddenCategories}`, href: "/soman/categories", icon: FolderKanban },
    { label: "站点标签", value: stats.totalTags, hint: "多维度筛选", href: "/soman/tags", icon: Tags },
    { label: "外网账号资料", value: stats.totalAccounts, hint: "仅管理员可读", href: "/soman/sites", icon: KeyRound },
    {
      label: "独立私密站点",
      value: stats.totalPrivateSites,
      hint: settings.privateNavSlug
        ? `路径 /${settings.privateNavSlug} · 已启用 ${stats.activePrivateSites}`
        : "独立页已关闭",
      href: "/soman/private",
      icon: Compass,
    },
    { label: "回收站站点", value: stats.trashSites, hint: "支持恢复或永久删除", href: "/soman/trash", icon: Trash2 },
  ];

  return (
    <SomanShell username={session.username} siteName={settings.siteName}>
      <div className="grid gap-6">
        <div className="rounded-xl border border-[#e7e7eb] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-[#27272a]">控制台概览</h1>
              <p className="mt-1 text-xs text-[#64646c]">
                当前会话已自动解锁前台所有“仅登录可见”分类以及站点详情页的外网账号凭据展示。
              </p>
            </div>
            <Link
              href="/soman/sites"
              className="inline-flex h-9 items-center rounded-md bg-[#b9471c] px-4 text-xs font-medium text-white hover:bg-[#9c3a16]"
            >
              管理站点与抓取
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                href={card.href}
                className="flex items-start justify-between rounded-xl border border-[#e7e7eb] bg-white p-5 transition hover:border-[#b9471c]/50"
              >
                <div>
                  <p className="text-xs text-[#64646c]">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold text-[#27272a]">{card.value}</p>
                  <p className="mt-1 text-xs text-[#64646c]">{card.hint}</p>
                </div>
                <span className="grid size-10 place-items-center rounded-lg bg-[#fff2eb] text-[#b9471c]">
                  <Icon size={18} />
                </span>
              </Link>
            );
          })}
        </div>

        <div className="rounded-xl border border-[#e7e7eb] bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#27272a]">
            <Lock size={16} className="text-[#b9471c]" />
            <span>安全提示</span>
          </div>
          <ul className="mt-3 grid gap-1.5 text-xs text-[#64646c]">
            <li>- 前台首页及 `/top` 对未登录访客不展示任何登录按钮或 `/soman` 入口。</li>
            <li>- 若在公共设备使用后离开，请及时点击右上角“退出”并在“站点与安全”中检查会话。</li>
          </ul>
        </div>
      </div>
    </SomanShell>
  );
}
