"use client";

import { ExternalLink, KeyRound, Pencil, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import type { CategoryWithCount } from "@/features/categories/types";
import type { TagWithCount } from "@/features/tags/types";
import { SiteLogo } from "@/shared/ui";

import { saveSiteAction, toggleSiteFlagAction, trashSitesAction } from "../actions";
import type { AdminSiteItem, FetchedSiteMetadata } from "../types";

import { AccountsDrawer } from "./accounts-drawer";

export function SitesManager({
  items,
  total,
  page,
  pageSize,
  search,
  selectedCategoryId,
  selectedTagId,
  selectedStatus,
  categories,
  tags,
}: {
  items: AdminSiteItem[];
  total: number;
  page: number;
  pageSize: number;
  search: string;
  selectedCategoryId: string;
  selectedTagId: string;
  selectedStatus: string;
  categories: CategoryWithCount[];
  tags: TagWithCount[];
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<AdminSiteItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [accountsSite, setAccountsSite] = useState<AdminSiteItem | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // 弹窗表单草稿状态（支持抓取自动填充与覆盖保护）
  const [draftName, setDraftName] = useState("");
  const [draftUrl, setDraftUrl] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftLogoKey, setDraftLogoKey] = useState("");
  const [removeLogo, setRemoveLogo] = useState(false);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [metaWarnings, setMetaWarnings] = useState<string[]>([]);
  const fetchTokenRef = useRef(0);

  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  async function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setFormError(null);
    const res = await saveSiteAction(undefined, new FormData(e.currentTarget));
    setPending(false);
    if (res.ok) {
      setModalOpen(false);
      setEditing(null);
      setNotice({ ok: true, text: res.message ?? "已保存" });
    } else {
      setFormError(res.error);
    }
  }

  function openCreate() {
    fetchTokenRef.current += 1;
    setEditing(null);
    setDraftName("");
    setDraftUrl("");
    setDraftDesc("");
    setDraftLogoKey("");
    setRemoveLogo(false);
    setMetaWarnings([]);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(site: AdminSiteItem) {
    fetchTokenRef.current += 1;
    setEditing(site);
    setDraftName(site.name);
    setDraftUrl(site.url);
    setDraftDesc(site.description);
    setDraftLogoKey(site.logoKey ?? "");
    setRemoveLogo(false);
    setMetaWarnings([]);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleFetchMeta() {
    const url = draftUrl.trim();
    if (!url) {
      setMetaWarnings(["请先输入以 http:// 或 https:// 开头的网址"]);
      return;
    }
    const token = ++fetchTokenRef.current;
    setFetchingMeta(true);
    setMetaWarnings([]);
    try {
      const res = await fetch("/api/soman/fetch-meta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const json = (await res.json()) as { ok: boolean; data?: FetchedSiteMetadata; error?: string };
      if (token !== fetchTokenRef.current) return;
      if (!res.ok || !json.ok || !json.data) {
        setMetaWarnings([json.error ?? "抓取站点信息失败"]);
        return;
      }
      if (json.data.name) setDraftName(json.data.name);
      if (json.data.description) setDraftDesc(json.data.description);
      if (json.data.logoKey) {
        setDraftLogoKey(json.data.logoKey);
        setRemoveLogo(false);
      }
      setMetaWarnings(json.data.warnings);
    } catch {
      if (token === fetchTokenRef.current) {
        setMetaWarnings(["网络异常，抓取站点信息失败"]);
      }
    } finally {
      if (token === fetchTokenRef.current) {
        setFetchingMeta(false);
      }
    }
  }

  function applyFilters(next: {
    search?: string;
    category?: string;
    tag?: string;
    status?: string;
    page?: number;
  }) {
    const query = new URLSearchParams();
    const s = next.search !== undefined ? next.search : (searchInputRef.current?.value ?? search).trim();
    const c = next.category !== undefined ? next.category : selectedCategoryId;
    const t = next.tag !== undefined ? next.tag : selectedTagId;
    const st = next.status !== undefined ? next.status : selectedStatus;
    if (s) query.set("search", s);
    if (c) query.set("category", c);
    if (t) query.set("tag", t);
    if (st) query.set("status", st);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    setSelectedIds([]);
    const qs = query.toString();
    router.push(qs ? `/soman/sites?${qs}` : "/soman/sites");
  }

  async function handleToggleFlag(site: AdminSiteItem, field: "isPublished" | "isPinned") {
    const res = await toggleSiteFlagAction(site.id, field, !site[field]);
    setNotice(res.ok ? { ok: true, text: res.message ?? "状态已更新" } : { ok: false, text: res.error });
  }

  async function handleTrash(ids: string[]) {
    if (!window.confirm(`确定将选中的 ${ids.length} 个站点移入回收站吗？`)) return;
    const res = await trashSitesAction(ids);
    if (res.ok) setSelectedIds([]);
    setNotice(res.ok ? { ok: true, text: res.message ?? "已移入回收站" } : { ok: false, text: res.error });
  }

  const allSelected = items.length > 0 && items.every((item) => selectedIds.includes(item.id));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7e7eb] bg-white p-4">
        <div>
          <h1 className="text-base font-bold">站点管理</h1>
          <p className="mt-0.5 text-xs text-[#64646c]">共 {total} 个正常站点，支持分类标签组合筛选与账号管理</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 ? (
            <button
              type="button"
              onClick={() => void handleTrash(selectedIds)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 text-xs text-red-700"
            >
              <Trash2 size={14} /> 批量移入回收站 ({selectedIds.length})
            </button>
          ) : null}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#b9471c] px-4 text-xs font-medium text-white hover:bg-[#9c3a16]"
          >
            <Plus size={15} /> 新建站点
          </button>
        </div>
      </div>

      <form
        key={`${search}|${selectedCategoryId}|${selectedTagId}`}
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters({
            search: (searchInputRef.current?.value ?? "").trim(),
            category: selectedCategoryId,
            tag: selectedTagId,
            page: 1,
          });
        }}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e7e7eb] bg-white p-3 text-xs"
      >
        <select
          value={selectedCategoryId}
          onChange={(e) => {
            applyFilters({ category: e.target.value, page: 1 });
          }}
          className="h-9 min-w-[140px] flex-1 rounded-md border border-[#e7e7eb] bg-white px-2.5 sm:flex-initial"
        >
          <option value="">全部分类</option>
          <option value="__uncategorized__">未分类站点</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={selectedTagId}
          onChange={(e) => {
            applyFilters({ tag: e.target.value, page: 1 });
          }}
          className="h-9 min-w-[140px] flex-1 rounded-md border border-[#e7e7eb] bg-white px-2.5 sm:flex-initial"
        >
          <option value="">全部标签</option>
          {tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => {
            applyFilters({ status: e.target.value, page: 1 });
          }}
          className="h-9 min-w-[120px] flex-1 rounded-md border border-[#e7e7eb] bg-white px-2.5 sm:flex-initial"
        >
          <option value="">全部状态</option>
          <option value="published">已发布</option>
          <option value="draft">草稿（未发布）</option>
          <option value="pinned">已置顶</option>
        </select>

        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search size={14} className="absolute top-2.5 left-2.5 text-[#64646c]" />
          <input
            ref={searchInputRef}
            defaultValue={search}
            placeholder="搜索名称或域名..."
            className="h-9 w-full rounded-md border border-[#e7e7eb] pl-8 pr-3 outline-none focus:border-[#b9471c]"
          />
        </div>

        <button type="submit" className="h-9 rounded-md border border-[#e7e7eb] px-3 hover:border-[#b9471c]">
          查询
        </button>
        {search || selectedCategoryId || selectedTagId || selectedStatus ? (
          <Link href="/soman/sites" className="px-2 text-[#b9471c] hover:underline">
            重置
          </Link>
        ) : null}
      </form>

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
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#e7e7eb] bg-[#fafafa] text-[#64646c]">
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => setSelectedIds(allSelected ? [] : items.map((item) => item.id))}
                  aria-label="全选"
                />
              </th>
              <th className="px-4 py-3 font-medium">站点</th>
              <th className="px-4 py-3 font-medium">分类</th>
              <th className="px-4 py-3 font-medium">标签</th>
              <th className="px-4 py-3 font-medium">排序</th>
              <th className="px-4 py-3 font-medium">发布</th>
              <th className="px-4 py-3 font-medium">置顶</th>
              <th className="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-[#64646c]">
                  暂无符合条件的站点
                </td>
              </tr>
            ) : (
              items.map((site) => (
                <tr key={site.id} className="border-b border-[#e7e7eb] last:border-b-0">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(site.id)}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(site.id) ? prev.filter((id) => id !== site.id) : [...prev, site.id],
                        )
                      }
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <SiteLogo logoKey={site.logoKey} name={site.name} size={32} />
                      <div className="min-w-0 max-w-[260px]">
                        <div className="truncate font-medium text-[#27272a]" title={site.name}>
                          {site.name}
                        </div>
                        <a
                          href={site.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1 truncate text-[11px] text-[#64646c] hover:text-[#b9471c]"
                        >
                          <span className="truncate">{site.host}</span>
                          <ExternalLink size={10} />
                        </a>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#64646c]">{site.category?.name ?? "未分类"}</td>
                  <td className="max-w-[180px] px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {site.tags.length === 0 ? (
                        <span className="text-[#64646c]">-</span>
                      ) : (
                        site.tags.map((t) => (
                          <span key={t.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                            {t.name}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#64646c]">{site.sortOrder}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleFlag(site, "isPublished")}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        site.isPublished ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {site.isPublished ? "已发布" : "草稿"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleFlag(site, "isPinned")}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        site.isPinned ? "bg-[#fff2eb] text-[#b9471c]" : "bg-zinc-100 text-zinc-500"
                      }`}
                    >
                      {site.isPinned ? "已置顶" : "普通"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAccountsSite(site)}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 hover:border-[#b9471c] hover:text-[#b9471c]"
                      >
                        <KeyRound size={12} /> 账号 ({site.accountCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(site)}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 hover:border-[#b9471c] hover:text-[#b9471c]"
                      >
                        <Pencil size={12} /> 编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTrash([site.id])}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={12} />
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
            <button
              type="button"
              onClick={() => applyFilters({ page: page - 1 })}
              className="rounded border border-[#e7e7eb] bg-white px-3 py-1.5"
            >
              上一页
            </button>
          ) : null}
          <span className="py-1.5 text-[#64646c]">
            第 {page} / {totalPages} 页
          </span>
          {page < totalPages ? (
            <button
              type="button"
              onClick={() => applyFilters({ page: page + 1 })}
              className="rounded border border-[#e7e7eb] bg-white px-3 py-1.5"
            >
              下一页
            </button>
          ) : null}
        </div>
      ) : null}

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">{editing ? "编辑站点" : "新建站点"}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#64646c]">
                <X size={18} />
              </button>
            </div>

            <form key={editing?.id ?? "new"} onSubmit={handleFormSubmit} className="grid gap-4 text-xs">
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <input type="hidden" name="logoKey" value={removeLogo ? "" : draftLogoKey} />
              <input type="hidden" name="removeLogo" value={String(removeLogo)} />

              <div className="grid gap-1.5">
                <label className="font-medium">目标网址（HTTP / HTTPS）</label>
                <div className="flex gap-2">
                  <input
                    name="url"
                    required
                    placeholder="https://example.com"
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    className="h-9 flex-1 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleFetchMeta()}
                    disabled={fetchingMeta}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#b9471c] bg-[#fff2eb] px-3 font-medium text-[#b9471c] disabled:opacity-60"
                  >
                    <Sparkles size={14} />
                    <span>{fetchingMeta ? "抓取中..." : "抓取站点信息"}</span>
                  </button>
                </div>
                {metaWarnings.length > 0 ? (
                  <div className="rounded bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                    {metaWarnings.map((w, idx) => (
                      <div key={idx}>{w}</div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <label className="font-medium">站点名称</label>
                  <input
                    name="name"
                    required
                    maxLength={100}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                </div>
                <div className="grid gap-1.5">
                  <label className="font-medium">所属分类（未分类站点不可发布或置顶）</label>
                  <select
                    name="categoryId"
                    defaultValue={editing?.categoryId ?? ""}
                    className="h-9 rounded-md border border-[#e7e7eb] bg-white px-2.5 outline-none focus:border-[#b9471c]"
                  >
                    <option value="">暂不分类</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name} {cat.requiresLogin ? "(仅登录)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-1.5">
                <label className="font-medium">站点简介</label>
                <textarea
                  name="description"
                  rows={3}
                  maxLength={2000}
                  value={draftDesc}
                  onChange={(e) => setDraftDesc(e.target.value)}
                  className="rounded-md border border-[#e7e7eb] p-2.5 outline-none focus:border-[#b9471c]"
                />
              </div>

              <div className="grid gap-1.5">
                <label className="font-medium">站点图标（可抓取或本地上传 JPEG / PNG / WebP / ICO）</label>
                <div className="flex flex-wrap items-center gap-3">
                  {draftLogoKey && !removeLogo ? (
                    <>
                      <SiteLogo logoKey={draftLogoKey} name={draftName || "图标预览"} size={44} />
                      <button
                        type="button"
                        onClick={() => setRemoveLogo(true)}
                        className="rounded border border-red-200 px-2.5 py-1 text-red-600"
                      >
                        清除图标
                      </button>
                    </>
                  ) : null}
                  <input
                    type="file"
                    name="logo"
                    accept="image/png,image/jpeg,image/webp,image/x-icon,image/vnd.microsoft.icon,.ico"
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <label className="font-medium">关联标签（多选）</label>
                <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto rounded-md border border-[#e7e7eb] p-2.5">
                  {tags.length === 0 ? (
                    <span className="text-[#64646c]">暂无标签</span>
                  ) : (
                    tags.map((tag) => {
                      const checked = editing?.tags.some((t) => t.id === tag.id) ?? false;
                      return (
                        <label
                          key={tag.id}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#e7e7eb] px-2 py-1 hover:bg-[#fafafa]"
                        >
                          <input type="checkbox" name="tagIds" value={tag.id} defaultChecked={checked} />
                          <span>{tag.name}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <label className="font-medium">排序值（默认 1000000，越小越靠前）</label>
                  <input
                    name="sortOrder"
                    type="number"
                    defaultValue={editing?.sortOrder ?? 1_000_000}
                    className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                </div>
                <div className="flex flex-col justify-end gap-2 pb-1">
                  <label className="inline-flex items-center gap-2">
                    <input
                      name="isPublished"
                      type="checkbox"
                      defaultChecked={editing ? editing.isPublished : true}
                    />
                    <span>公开发布</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input name="isPinned" type="checkbox" defaultChecked={editing ? editing.isPinned : false} />
                    <span>置顶到 /top 页面</span>
                  </label>
                </div>
              </div>

              {formError ? <p className="rounded bg-red-50 px-3 py-2 text-red-700">{formError}</p> : null}

              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 rounded-md border border-[#e7e7eb] px-4"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="h-9 rounded-md bg-[#b9471c] px-5 font-medium text-white disabled:opacity-60"
                >
                  {pending ? "保存中..." : "保存站点"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {accountsSite ? <AccountsDrawer site={accountsSite} onClose={() => setAccountsSite(null)} /> : null}
    </div>
  );
}
