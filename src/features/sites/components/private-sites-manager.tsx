"use client";

import { ExternalLink, FileJson, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { updatePrivateNavSlugAction } from "@/features/settings/actions";

import {
  deletePrivateSiteAction,
  importPrivateSitesAction,
  savePrivateSiteAction,
  togglePrivateSiteAction,
} from "../actions";
import type { PrivateSiteRecord } from "../types";

export function PrivateSitesManager({
  sites,
  privateNavSlug,
  initialSearch,
}: {
  sites: PrivateSiteRecord[];
  privateNavSlug: string;
  initialSearch: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState(initialSearch);
  const [editing, setEditing] = useState<PrivateSiteRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [slugState, slugAction, slugPending] = useActionState(updatePrivateNavSlugAction, undefined);
  const [saveState, saveAction, savePending] = useActionState(savePrivateSiteAction, undefined);
  const [importState, importAction, importPending] = useActionState(importPrivateSitesAction, undefined);

  const modalOpen = creating || editing !== null;

  function applySearch(e: React.FormEvent) {
    e.preventDefault();
    const q = search.trim();
    router.push(q ? `/soman/private?search=${encodeURIComponent(q)}` : "/soman/private");
  }

  async function handleToggle(site: PrivateSiteRecord) {
    const res = await togglePrivateSiteAction(site.id, !site.isActive);
    setNotice(res.ok ? (res.message ?? "状态已更新") : res.error);
  }

  async function handleDelete(site: PrivateSiteRecord) {
    if (!confirm(`确定删除独立站点「${site.name}」吗？此操作不可撤销。`)) return;
    const res = await deletePrivateSiteAction(site.id);
    setNotice(res.ok ? (res.message ?? "已删除") : res.error);
  }

  return (
    <div className="grid gap-5">
      <section className="rounded-xl border border-[#e7e7eb] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-base font-bold text-[#27272a]">独立私密导航页</h1>
            <p className="mt-1 text-xs text-[#64646c]">
              所有独立站点统一存入 SQLite 数据库，不再依赖外部 JSON 文件。支持自定义访问路径或留空关闭。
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
          <form onSubmit={applySearch} className="flex flex-wrap items-center gap-2 text-xs">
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
            {initialSearch ? (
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
              onClick={() => {
                setEditing(null);
                setCreating(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#b9471c] px-4 font-medium text-white hover:bg-[#9c3a16]"
            >
              <Plus size={14} /> 新建独立站点
            </button>
          </div>
        </div>

        {notice ? <p className="mt-3 rounded bg-slate-100 px-3 py-2 text-xs text-slate-700">{notice}</p> : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e7e7eb] text-[#64646c]">
                <th className="py-2.5 pr-3 font-medium">排序</th>
                <th className="py-2.5 pr-3 font-medium">站点名称</th>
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
                    暂无独立站点记录，可点击右上角「新建独立站点」或「批量导入 JSON」。
                  </td>
                </tr>
              ) : (
                sites.map((site) => (
                  <tr key={site.id} className="border-b border-[#f0f0f3] hover:bg-[#fafafb]">
                    <td className="py-2.5 pr-3 tabular-nums text-[#64646c]">{site.sortOrder}</td>
                    <td className="py-2.5 pr-3 font-medium text-[#27272a]">{site.name}</td>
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
                          onClick={() => {
                            setCreating(false);
                            setEditing(site);
                          }}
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setCreating(false);
              setEditing(null);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e7e7eb] pb-3">
              <h2 className="text-sm font-bold">{editing ? "编辑独立站点" : "新建独立站点"}</h2>
              <button
                type="button"
                onClick={() => {
                  setCreating(false);
                  setEditing(null);
                }}
                className="rounded p-1 text-[#64646c] hover:bg-[#f4f5f6]"
              >
                <X size={16} />
              </button>
            </div>

            <form
              key={editing?.id ?? "new-private-site"}
              action={saveAction}
              className="mt-4 grid gap-3 text-xs"
            >
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}

              <div className="grid gap-1">
                <label className="font-medium">站点名称</label>
                <input
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={editing?.name ?? ""}
                  className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                />
              </div>

              <div className="grid gap-1">
                <label className="font-medium">站点网址（HTTP/HTTPS）</label>
                <input
                  name="url"
                  type="url"
                  required
                  defaultValue={editing?.url ?? ""}
                  placeholder="https://example.com/"
                  className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                />
              </div>

              <div className="grid gap-1">
                <label className="font-medium">站点简介</label>
                <textarea
                  name="description"
                  rows={3}
                  maxLength={2000}
                  defaultValue={editing?.description ?? ""}
                  className="rounded-md border border-[#e7e7eb] p-2.5 outline-none focus:border-[#b9471c]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1">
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

              {saveState ? (
                <p
                  className={`rounded px-3 py-2 ${
                    saveState.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
                  }`}
                >
                  {saveState.ok ? saveState.message : saveState.error}
                </p>
              ) : null}

              <div className="mt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setEditing(null);
                  }}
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImporting(false);
          }}
        >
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
    </div>
  );
}
