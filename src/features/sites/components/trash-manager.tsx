"use client";

import { RotateCcw, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { SiteLogo } from "@/shared/ui";

import { purgeSitesAction, restoreSitesAction } from "../actions";
import type { AdminSiteItem } from "../types";

export function TrashManager({
  items,
  total,
  page,
  pageSize,
  search,
}: {
  items: AdminSiteItem[];
  total: number;
  page: number;
  pageSize: number;
  search: string;
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchDraft, setSearchDraft] = useState(search);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const allSelected = items.length > 0 && items.every((item) => selectedIds.includes(item.id));

  function toggleAll() {
    setSelectedIds(allSelected ? [] : items.map((item) => item.id));
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  async function handleRestore(ids: string[]) {
    const res = await restoreSitesAction(ids);
    if (res.ok) setSelectedIds([]);
    setNotice(res.ok ? { ok: true, text: res.message ?? "已恢复" } : { ok: false, text: res.error });
  }

  async function handlePurge(ids: string[]) {
    if (!window.confirm(`确定要永久删除选中的 ${ids.length} 个站点吗？连带关联的外网账号与标签关联将被不可逆清除！`)) {
      return;
    }
    const res = await purgeSitesAction(ids);
    if (res.ok) setSelectedIds([]);
    setNotice(res.ok ? { ok: true, text: res.message ?? "已永久删除" } : { ok: false, text: res.error });
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchDraft.trim();
    router.push(q ? `/soman/trash?search=${encodeURIComponent(q)}` : "/soman/trash");
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7e7eb] bg-white p-4">
        <div>
          <h1 className="text-base font-bold">站点回收站</h1>
          <p className="mt-0.5 text-xs text-[#64646c]">共 {total} 个已删除站点，支持恢复或二次确认后永久清理</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => void handleRestore(selectedIds)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#e7e7eb] bg-white px-3 text-xs hover:border-[#b9471c] hover:text-[#b9471c]"
              >
                <RotateCcw size={13} /> 批量恢复 ({selectedIds.length})
              </button>
              <button
                type="button"
                onClick={() => void handlePurge(selectedIds)}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-red-600 px-3 text-xs text-white hover:bg-red-700"
              >
                <Trash2 size={13} /> 批量永久删除 ({selectedIds.length})
              </button>
            </>
          ) : null}

          <form onSubmit={handleSearch} className="flex items-center gap-1.5">
            <div className="relative">
              <Search size={14} className="absolute top-2.5 left-2.5 text-[#64646c]" />
              <input
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="搜索名称或域名..."
                className="h-9 rounded-md border border-[#e7e7eb] pl-8 pr-3 text-xs outline-none focus:border-[#b9471c]"
              />
            </div>
            <button type="submit" className="h-9 rounded-md border border-[#e7e7eb] px-3 text-xs">
              搜索
            </button>
          </form>
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs ${
            notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X size={14} />
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-[#e7e7eb] bg-white">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#e7e7eb] bg-[#fafafa] text-[#64646c]">
              <th className="w-10 px-4 py-3">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="全选" />
              </th>
              <th className="px-4 py-3 font-medium">站点</th>
              <th className="px-4 py-3 font-medium">分类</th>
              <th className="px-4 py-3 font-medium">外网账号数</th>
              <th className="px-4 py-3 font-medium">删除时间</th>
              <th className="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-[#64646c]">
                  回收站为空
                </td>
              </tr>
            ) : (
              items.map((site) => (
                <tr key={site.id} className="border-b border-[#e7e7eb] last:border-b-0">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(site.id)}
                      onChange={() => toggleOne(site.id)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <SiteLogo logoKey={site.logoKey} name={site.name} size={32} />
                      <div className="min-w-0">
                        <div className="font-medium text-[#27272a]">{site.name}</div>
                        <div className="truncate text-[11px] text-[#64646c]">{site.url}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#64646c]">{site.category?.name ?? "未分类"}</td>
                  <td className="px-4 py-3">{site.accountCount}</td>
                  <td className="px-4 py-3 text-[#64646c]">
                    {site.deletedAt ? new Date(site.deletedAt).toLocaleString("zh-CN") : "-"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRestore([site.id])}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2.5 py-1 hover:border-[#b9471c] hover:text-[#b9471c]"
                      >
                        <RotateCcw size={12} /> 恢复
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePurge([site.id])}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={12} /> 永久删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 ? (
        <div className="flex justify-center gap-3 text-xs">
          {page > 1 ? (
            <Link
              href={`/soman/trash?page=${page - 1}${search ? `&search=${encodeURIComponent(search)}` : ""}`}
              className="rounded border border-[#e7e7eb] bg-white px-3 py-1.5"
            >
              上一页
            </Link>
          ) : null}
          <span className="py-1.5 text-[#64646c]">
            第 {page} / {totalPages} 页
          </span>
          {page < totalPages ? (
            <Link
              href={`/soman/trash?page=${page + 1}${search ? `&search=${encodeURIComponent(search)}` : ""}`}
              className="rounded border border-[#e7e7eb] bg-white px-3 py-1.5"
            >
              下一页
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
