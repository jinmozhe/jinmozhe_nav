"use client";

import {
  Compass,
  ExternalLink,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";

import { logoutAction } from "../actions";

const NAV_ITEMS = [
  { href: "/soman", label: "控制台概览", icon: LayoutDashboard, exact: true },
  { href: "/soman/sites", label: "站点管理", icon: Globe, exact: false },
  { href: "/soman/private", label: "独立私密页", icon: Compass, exact: false },
  { href: "/soman/categories", label: "分类管理", icon: FolderKanban, exact: false },
  { href: "/soman/tags", label: "标签管理", icon: Tags, exact: false },
  { href: "/soman/trash", label: "回收站", icon: Trash2, exact: false },
  { href: "/soman/settings", label: "站点与安全", icon: Settings, exact: false },
];

export function SomanShell({
  username,
  siteName,
  children,
}: {
  username: string;
  siteName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerBackdropDownRef = useRef(false);

  const menuLinks = (
    <nav className="grid gap-1 p-3" aria-label="后台导航">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setDrawerOpen(false)}
            className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition ${
              active
                ? "bg-[#fff2eb] font-semibold text-[#b9471c]"
                : "text-[#64646c] hover:bg-[#f4f5f6] hover:text-[#27272a]"
            }`}
          >
            <Icon size={17} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-[#f7f7f9] text-[#27272a]">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#e7e7eb] bg-white px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="inline-grid size-9 place-items-center rounded-md text-[#64646c] hover:bg-[#f4f5f6] lg:hidden"
            aria-label="打开后台菜单"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={19} />
          </button>
          <Link href="/soman" className="text-sm font-bold text-[#27272a]">
            {siteName} · 管理后台
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#e7e7eb] px-3 py-1.5 text-xs text-[#27272a] hover:border-[#b9471c] hover:text-[#b9471c]"
          >
            <span>查看前台</span>
            <ExternalLink size={13} />
          </Link>
          <span className="hidden text-xs text-[#64646c] sm:inline">管理员：{username}</span>
          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#e7e7eb] px-3 py-1.5 text-xs text-[#64646c] hover:border-red-300 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut size={13} />
              <span>退出</span>
            </button>
          </form>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1440px]">
        <aside className="hidden w-56 shrink-0 border-r border-[#e7e7eb] bg-white lg:block lg:min-h-[calc(100dvh-3.5rem)]">
          {menuLinks}
        </aside>

        {drawerOpen ? (
          <div
            className="fixed inset-0 z-50 flex bg-black/35 lg:hidden"
            onPointerDown={(e) => {
              drawerBackdropDownRef.current = e.target === e.currentTarget;
            }}
            onClick={(e) => {
              const shouldClose = drawerBackdropDownRef.current && e.target === e.currentTarget;
              drawerBackdropDownRef.current = false;
              if (shouldClose) setDrawerOpen(false);
            }}
          >
            <div className="w-64 bg-white">
              <div className="flex h-14 items-center justify-between border-b border-[#e7e7eb] px-4">
                <span className="text-sm font-bold">后台导航</span>
                <button
                  type="button"
                  className="inline-grid size-9 place-items-center rounded-md text-[#64646c]"
                  onClick={() => setDrawerOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
              {menuLinks}
            </div>
          </div>
        ) : null}

        <main className="min-w-0 flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
