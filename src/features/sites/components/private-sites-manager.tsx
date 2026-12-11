"use client";

import { ExternalLink, FileJson, KeyRound, Pencil, Plus, Search, Sparkles, Tag, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";

import { updatePrivateNavSlugAction } from "@/features/settings/actions";
import { SiteLogo } from "@/shared/ui";

import {
  deletePrivateSiteAction,
  deletePrivateTagAction,
  importPrivateSitesAction,
  savePrivateSiteAction,
  savePrivateTagAction,
  togglePrivateSiteAction,
  togglePrivateTagAction,
} from "../actions";
import type { FetchedSiteMetadata, PrivateSiteRecord, PrivateTagRecord } from "../types";

import { AccountsDrawer } from "./accounts-drawer";

export function PrivateSitesManager({
  sites,
  tags,
  privateNavSlug,
  initialSearch,
  selectedTagId,
}: {
  sites: PrivateSiteRecord[];
  tags: PrivateTagRecord[];
  privateNavSlug: string;
  initialSearch: string;
  selectedTagId: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState(initialSearch);
  const [editing, setEditing] = useState<PrivateSiteRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [accountsSite, setAccountsSite] = useState<PrivateSiteRecord | null>(null);
  const [importing, setImporting] = useState(false);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<PrivateTagRecord | null>(null);
  const [tagPending, setTagPending] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // 弹窗表单草稿状态（支持抓取元信息与本地上传图标预览）
  const [draftName, setDraftName] = useState("");
  const [draftUrl, setDraftUrl] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftLogoKey, setDraftLogoKey] = useState("");
  const [removeLogo, setRemoveLogo] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [metaWarnings, setMetaWarnings] = useState<string[]>([]);
  const [savePending, setSavePending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fetchTokenRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [slugState, slugAction, slugPending] = useActionState(updatePrivateNavSlugAction, undefined);
  const [importState, importAction, importPending] = useActionState(importPrivateSitesAction, undefined);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  function clearLocalFileSelection() {
    setLocalPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function closeModal() {
    fetchTokenRef.current += 1;
    clearLocalFileSelection();
    setModalOpen(false);
    setEditing(null);
    setFetchingMeta(false);
  }

  function openCreate() {
    fetchTokenRef.current += 1;
    clearLocalFileSelection();
    setEditing(null);
    setDraftName("");
    setDraftUrl("");
    setDraftDesc("");
    setDraftLogoKey("");
    setRemoveLogo(false);
    setMetaWarnings([]);
    setFormError(null);
    setFetchingMeta(false);
    setModalOpen(true);
  }

  function openEdit(site: PrivateSiteRecord) {
    fetchTokenRef.current += 1;
    clearLocalFileSelection();
    setEditing(site);
    setDraftName(site.name);
    setDraftUrl(site.url);
    setDraftDesc(site.description);
    setDraftLogoKey(site.logoKey ?? "");
    setRemoveLogo(false);
    setMetaWarnings([]);
    setFormError(null);
    setFetchingMeta(false);
    setModalOpen(true);
  }

  function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      setLocalPreviewUrl(URL.createObjectURL(file));
      setRemoveLogo(false);
    } else {
      setLocalPreviewUrl(null);
    }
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

      // 新建时自动填充全部字段，编辑时仅补全空字段，避免误覆盖已修改的名称与简介
      if (json.data.name && (!editing || !draftName.trim())) {
        setDraftName(json.data.name);
      }
      if (json.data.description && (!editing || !draftDesc.trim())) {
        setDraftDesc(json.data.description);
      }
      if (json.data.logoKey) {
        clearLocalFileSelection();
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

  async function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavePending(true);
    setFormError(null);
    const res = await savePrivateSiteAction(undefined, new FormData(e.currentTarget));
    setSavePending(false);
    if (res.ok) {
      closeModal();
      setNotice({ ok: true, text: res.message ?? "已保存" });
    } else {
      setFormError(res.error);
    }
  }

  function applyFilters(next: { search?: string; tagId?: string }) {
    const query = new URLSearchParams();
    const q = (next.search !== undefined ? next.search : search).trim();
    const t = next.tagId !== undefined ? next.tagId : selectedTagId;
    if (q) query.set("search", q);
    if (t) query.set("tag", t);
    const qs = query.toString();
    router.push(qs ? `/soman/private?${qs}` : "/soman/private");
  }

  function applySearch(e: React.FormEvent) {
    e.preventDefault();
    applyFilters({ search });
  }

  function openCreateTag() {
    setEditingTag(null);
    setTagError(null);
    setTagModalOpen(true);
  }

  function openEditTag(tag: PrivateTagRecord) {
    setEditingTag(tag);
    setTagError(null);
    setTagModalOpen(true);
  }

  async function handleTagFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTagPending(true);
    setTagError(null);
    const res = await savePrivateTagAction(undefined, new FormData(e.currentTarget));
    setTagPending(false);
    if (res.ok) {
      setTagModalOpen(false);
      setEditingTag(null);
      setNotice({ ok: true, text: res.message ?? "标签已保存" });
    } else {
      setTagError(res.error);
    }
  }

  async function handleToggleTag(tag: PrivateTagRecord) {
    const res = await togglePrivateTagAction(tag.id, !tag.isActive);
    setNotice(res.ok ? { ok: true, text: res.message ?? "标签状态已更新" } : { ok: false, text: res.error });
  }

  async function handleDeleteTag(tag: PrivateTagRecord) {
    if (!confirm(`确定删除独立标签「${tag.name}」吗？关联站点不会被删除。`)) return;
    const res = await deletePrivateTagAction(tag.id);
    if (res.ok && selectedTagId === tag.id) {
      applyFilters({ tagId: "" });
    }
    setNotice(res.ok ? { ok: true, text: res.message ?? "标签已删除" } : { ok: false, text: res.error });
  }

  async function handleToggle(site: PrivateSiteRecord) {
    const res = await togglePrivateSiteAction(site.id, !site.isActive);
    setNotice(res.ok ? { ok: true, text: res.message ?? "状态已更新" } : { ok: false, text: res.error });
  }

  async function handleDelete(site: PrivateSiteRecord) {
    if (!confirm(`确定删除独立站点「${site.name}」吗？此操作不可撤销。`)) return;
    const res = await deletePrivateSiteAction(site.id);
    setNotice(res.ok ? { ok: true, text: res.message ?? "已删除" } : { ok: false, text: res.error });
  }

  return (
    <div className="grid gap-5">
      <section className="rounded-xl border border-[#e7e7eb] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-base font-bold text-[#27272a]">独立私密导航页</h1>
            <p className="mt-1 text-xs text-[#64646c]">
              所有独立站点统一存入 SQLite 数据库，仅管理员登录后可打开（未登录访问返回 404），支持站点账号资料管理与自定义路径。
            </p>
          </div>
          {privateNavSlug ? (
            <a
              href={`/${encodeURIComponent(privateNavSlug)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#e7e7eb] px-3 text-xs font-medium text-[#27272a] hover:border-[#b9471c] hover:text-[#b9471c]"
            >
              <span>访问 /{privateNavSlug}</span>
              <ExternalLink size={13} />
            </a>
          ) : (
            <span className="inline-flex h-9 items-center rounded-md bg-slate-100 px-3 text-xs text-slate-600">
              当前已关闭访问（返回 404）
            </span>
          )}
        </div>

        <form action={slugAction} className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="private-nav-slug" className="font-medium text-[#27272a]">
            访问路径：
          </label>
          <div className="flex items-center gap-1">
            <span className="text-[#64646c]">/</span>
            <input
              id="private-nav-slug"
              name="privateNavSlug"
              defaultValue={privateNavSlug}
              maxLength={64}
              placeholder="默认 x，留空则关闭"
              className="h-9 w-52 rounded-md border border-[#e7e7eb] px-2.5 outline-none focus:border-[#b9471c]"
            />
          </div>
          <button
            type="submit"
            disabled={slugPending}
            className="h-9 rounded-md bg-[#b9471c] px-4 font-medium text-white hover:bg-[#9c3a16] disabled:opacity-60"
          >
            {slugPending ? "保存中..." : "保存路径"}
          </button>
          <span className="text-[11px] text-[#64646c]">
            支持字母、数字、下划线或连字符；自动附加 noindex 与 no-store 响应头
          </span>
        </form>

        {slugState ? (
          <p
            className={`mt-3 rounded px-3 py-2 text-xs ${
              slugState.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
            }`}
          >
            {slugState.ok ? slugState.message : slugState.error}
          </p>
        ) : null}
      </section>

      <section className="rounded-xl border border-[#e7e7eb] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#27272a]">
              <Tag size={15} className="text-[#b9471c]" />
              <span>独立页标签</span>
            </h2>
            <p className="mt-0.5 text-xs text-[#64646c]">
              仅用于独立私密导航页顶部筛选展示，与主导航公开标签完全隔离。
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateTag}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#b9471c] bg-[#fff2eb] px-3 text-xs font-medium text-[#b9471c] hover:bg-[#ffe5d6]"
          >
            <Plus size={13} /> 新建标签
          </button>
        </div>

        {tags.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-[#e7e7eb] py-4 text-center text-xs text-[#64646c]">
            暂无独立标签，点击右上角「新建标签」即可添加并在独立导航页展示。
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {tags.map((tag) => (
              <div
                key={tag.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e7e7eb] bg-[#fafafb] px-2.5 py-1.5"
              >
                <span className="font-medium text-[#27272a]">{tag.name}</span>
                <span className="tabular-nums text-[11px] text-[#64646c]">({tag.siteCount})</span>
                <button
                  type="button"
                  onClick={() => void handleToggleTag(tag)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    tag.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {tag.isActive ? "启用" : "停用"}
                </button>
                <button
                  type="button"
                  onClick={() => openEditTag(tag)}
                  title="编辑标签"
                  className="rounded p-1 text-[#64646c] hover:bg-white hover:text-[#b9471c]"
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteTag(tag)}
                  title="删除标签"
                  className="rounded p-1 text-[#64646c] hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#e7e7eb] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={applySearch} className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={selectedTagId}
              onChange={(e) => applyFilters({ tagId: e.target.value })}
              className="h-9 min-w-[130px] rounded-md border border-[#e7e7eb] bg-white px-2.5 outline-none focus:border-[#b9471c]"
            >
              <option value="">全部标签</option>
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name} ({tag.siteCount})
                </option>
              ))}
            </select>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#64646c]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索名称、网址或简介..."
                className="h-9 w-60 rounded-md border border-[#e7e7eb] pr-3 pl-8 outline-none focus:border-[#b9471c]"
              />
            </div>
            <button
              type="submit"
              className="h-9 rounded-md border border-[#e7e7eb] px-3 text-[#27272a] hover:border-[#b9471c]"
            >
              筛选
            </button>
            {initialSearch || selectedTagId ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  router.push("/soman/private");
                }}
                className="px-2 text-[#b9471c] hover:underline"
              >
                清除
              </button>
            ) : null}
          </form>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setImporting(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#e7e7eb] px-3 font-medium text-[#27272a] hover:border-[#b9471c] hover:text-[#b9471c]"
            >
              <FileJson size={14} /> 批量导入 JSON
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#b9471c] px-4 font-medium text-white hover:bg-[#9c3a16]"
            >
              <Plus size={14} /> 新建独立站点
            </button>
          </div>
        </div>

        {notice ? (
          <div
            role="status"
            className={`mt-3 flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs ${
              notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)}>
              <X size={14} />
            </button>
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e7e7eb] text-[#64646c]">
                <th className="py-2.5 pr-3 font-medium">排序</th>
                <th className="py-2.5 pr-3 font-medium">站点</th>
                <th className="py-2.5 pr-3 font-medium">网址</th>
                <th className="py-2.5 pr-3 font-medium">简介</th>
                <th className="py-2.5 pr-3 font-medium">状态</th>
                <th className="py-2.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {sites.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#64646c]">
                    暂无符合条件的独立站点记录，可点击右上角「新建独立站点」或「批量导入 JSON」。
                  </td>
                </tr>
              ) : (
                sites.map((site) => (
                  <tr key={site.id} className="border-b border-[#f0f0f3] hover:bg-[#fafafb]">
                    <td className="py-2.5 pr-3 tabular-nums text-[#64646c]">{site.sortOrder}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <SiteLogo logoKey={site.logoKey} name={site.name} size={32} />
                        <span className="max-w-[200px] truncate font-medium text-[#27272a]" title={site.name}>
                          {site.name}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-[240px] truncate py-2.5 pr-3">
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#b9471c] hover:underline"
                        title={site.url}
                      >
                        {site.url}
                      </a>
                    </td>
                    <td className="max-w-[260px] truncate py-2.5 pr-3 text-[#64646c]" title={site.description}>
                      {site.description || "-"}
                    </td>
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() => void handleToggle(site)}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          site.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {site.isActive ? "已启用" : "已停用"}
                      </button>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAccountsSite(site)}
                          className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 text-[#27272a] hover:border-[#b9471c] hover:text-[#b9471c]"
                        >
                          <KeyRound size={12} /> 账号 ({site.accountCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(site)}
                          className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 text-[#27272a] hover:border-[#b9471c]"
                        >
                          <Pencil size={12} /> 编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(site)}
                          className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={12} /> 删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-[#64646c]">共 {sites.length} 条记录</p>
      </section>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
          <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e7e7eb] pb-3">
              <h2 className="text-sm font-bold">{editing ? "编辑独立站点" : "新建独立站点"}</h2>
              <button
                type="button"
                onClick={closeModal}
                className="rounded p-1 text-[#64646c] hover:bg-[#f4f5f6]"
              >
                <X size={16} />
              </button>
            </div>

            <form
              key={editing?.id ?? "new-private-site"}
              onSubmit={handleFormSubmit}
              className="mt-4 grid gap-3.5 text-xs"
            >
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <input type="hidden" name="logoKey" value={removeLogo ? "" : draftLogoKey} />
              <input type="hidden" name="removeLogo" value={String(removeLogo)} />

              <div className="grid gap-1.5">
                <label className="font-medium">站点网址（HTTP / HTTPS）</label>
                <div className="flex gap-2">
                  <input
                    name="url"
                    type="url"
                    required
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    placeholder="https://example.com/"
                    className="h-9 flex-1 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleFetchMeta()}
                    disabled={fetchingMeta}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#b9471c] bg-[#fff2eb] px-3 font-medium text-[#b9471c] hover:bg-[#ffe5d6] disabled:opacity-60"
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
                  {localPreviewUrl ? (
                    <>
                      <span className="nav-site-icon" style={{ width: 44, height: 44, flexBasis: "44px" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={localPreviewUrl} alt={draftName || "待上传图标预览"} width={44} height={44} />
                      </span>
                      <button
                        type="button"
                        onClick={clearLocalFileSelection}
                        className="rounded border border-[#e7e7eb] px-2.5 py-1 text-[#64646c] hover:border-[#b9471c] hover:text-[#b9471c]"
                      >
                        取消选图
                      </button>
                    </>
                  ) : draftLogoKey && !removeLogo ? (
                    <>
                      <SiteLogo logoKey={draftLogoKey} name={draftName || "图标预览"} size={44} />
                      <button
                        type="button"
                        onClick={() => setRemoveLogo(true)}
                        className="rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50"
                      >
                        清除图标
                      </button>
                    </>
                  ) : null}
                  <input
                    ref={fileInputRef}
                    type="file"
                    name="logo"
                    accept="image/png,image/jpeg,image/webp,image/x-icon,image/vnd.microsoft.icon,.ico"
                    onChange={handleLogoFileChange}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <label className="font-medium">关联标签（多选）</label>
                <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto rounded-md border border-[#e7e7eb] p-2.5">
                  {tags.length === 0 ? (
                    <span className="text-[#64646c]">暂无独立标签，可先在页面上方创建</span>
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
                  <label className="font-medium">排序值（升序）</label>
                  <input
                    name="sortOrder"
                    type="number"
                    defaultValue={editing?.sortOrder ?? sites.length}
                    className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                </div>
                <label className="flex items-center gap-2 self-end pb-2 font-medium">
                  <input type="checkbox" name="isActive" defaultChecked={editing?.isActive ?? true} />
                  <span>在前台展示</span>
                </label>
              </div>

              {formError ? <p className="rounded bg-red-50 px-3 py-2 text-red-700">{formError}</p> : null}

              <div className="mt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="h-9 rounded-md border border-[#e7e7eb] px-4"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savePending}
                  className="h-9 rounded-md bg-[#b9471c] px-4 font-medium text-white disabled:opacity-60"
                >
                  {savePending ? "保存中..." : "保存"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {importing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e7e7eb] pb-3">
              <h2 className="text-sm font-bold">批量导入 JSON 数组</h2>
              <button
                type="button"
                onClick={() => setImporting(false)}
                className="rounded p-1 text-[#64646c] hover:bg-[#f4f5f6]"
              >
                <X size={16} />
              </button>
            </div>

            <form action={importAction} className="mt-4 grid gap-3 text-xs">
              <p className="text-[#64646c]">
                支持直接粘贴原 x-sites.json 格式数组（包含 name、url、description），系统会自动校验网址并跳过重复链接。
              </p>
              <textarea
                name="jsonPayload"
                required
                rows={10}
                placeholder='[{"name": "示例站点", "url": "https://example.com/", "description": "站点简介"}]'
                className="rounded-md border border-[#e7e7eb] p-3 font-mono text-xs outline-none focus:border-[#b9471c]"
              />

              {importState ? (
                <p
                  className={`rounded px-3 py-2 ${
                    importState.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
                  }`}
                >
                  {importState.ok ? importState.message : importState.error}
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImporting(false)}
                  className="h-9 rounded-md border border-[#e7e7eb] px-4"
                >
                  关闭
                </button>
                <button
                  type="submit"
                  disabled={importPending}
                  className="h-9 rounded-md bg-[#b9471c] px-4 font-medium text-white disabled:opacity-60"
                >
                  {importPending ? "导入中..." : "执行导入"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      {tagModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e7e7eb] pb-3">
              <h2 className="text-sm font-bold">{editingTag ? "编辑独立标签" : "新建独立标签"}</h2>
              <button
                type="button"
                onClick={() => {
                  setTagModalOpen(false);
                  setEditingTag(null);
                }}
                className="rounded p-1 text-[#64646c] hover:bg-[#f4f5f6]"
              >
                <X size={16} />
              </button>
            </div>

            <form key={editingTag?.id ?? "new-private-tag"} onSubmit={handleTagFormSubmit} className="mt-4 grid gap-3 text-xs">
              {editingTag ? <input type="hidden" name="id" value={editingTag.id} /> : null}
              <div className="grid gap-1">
                <label className="font-medium">标签名称</label>
                <input
                  name="name"
                  required
                  maxLength={40}
                  defaultValue={editingTag?.name ?? ""}
                  placeholder="例如：搜索引擎"
                  className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1">
                  <label className="font-medium">排序值（升序）</label>
                  <input
                    name="sortOrder"
                    type="number"
                    defaultValue={editingTag?.sortOrder ?? tags.length}
                    className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                </div>
                <label className="flex items-center gap-2 self-end pb-2 font-medium">
                  <input type="checkbox" name="isActive" defaultChecked={editingTag?.isActive ?? true} />
                  <span>在独立页展示</span>
                </label>
              </div>

              {tagError ? <p className="rounded bg-red-50 px-3 py-2 text-red-700">{tagError}</p> : null}

              <div className="mt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTagModalOpen(false);
                    setEditingTag(null);
                  }}
                  className="h-9 rounded-md border border-[#e7e7eb] px-4"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={tagPending}
                  className="h-9 rounded-md bg-[#b9471c] px-4 font-medium text-white disabled:opacity-60"
                >
                  {tagPending ? "保存中..." : "保存"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {accountsSite ? (
        <AccountsDrawer site={accountsSite} mode="private" onClose={() => setAccountsSite(null)} />
      ) : null}
    </div>
  );
}
