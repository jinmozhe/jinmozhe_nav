"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import { deleteTagAction, saveTagAction, toggleTagAction } from "../actions";
import type { TagWithCount } from "../types";

export function TagsManager({ tags }: { tags: TagWithCount[] }) {
  const [editing, setEditing] = useState<TagWithCount | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setFormError(null);
    const res = await saveTagAction(undefined, new FormData(e.currentTarget));
    setPending(false);
    if (res.ok) {
      setModalOpen(false);
      setEditing(null);
      setNotice({ ok: true, text: res.message ?? "已保存" });
    } else {
      setFormError(res.error);
    }
  }

  async function handleToggle(tag: TagWithCount) {
    const res = await toggleTagAction(tag.id, !tag.isActive);
    setNotice(res.ok ? { ok: true, text: res.message ?? "状态已更新" } : { ok: false, text: res.error });
  }

  async function handleDelete(tag: TagWithCount) {
    const tip =
      tag.siteCount > 0
        ? `标签“${tag.name}”当前关联了 ${tag.siteCount} 个站点，删除将仅解除关联而不删除站点，确定继续吗？`
        : `确定删除标签“${tag.name}”吗？`;
    if (!window.confirm(tip)) return;
    const res = await deleteTagAction(tag.id);
    setNotice(res.ok ? { ok: true, text: res.message ?? "已删除" } : { ok: false, text: res.error });
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7e7eb] bg-white p-4">
        <div>
          <h1 className="text-base font-bold">标签管理</h1>
          <p className="mt-0.5 text-xs text-[#64646c]">共 {tags.length} 个标签，删除标签仅解除站点关联</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#b9471c] px-4 text-xs font-medium text-white hover:bg-[#9c3a16]"
        >
          <Plus size={15} />
          <span>新建标签</span>
        </button>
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
        <table className="w-full min-w-[600px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#e7e7eb] bg-[#fafafa] text-[#64646c]">
              <th className="px-4 py-3 font-medium">标签名称</th>
              <th className="px-4 py-3 font-medium">说明</th>
              <th className="px-4 py-3 font-medium">关联站点数</th>
              <th className="px-4 py-3 font-medium">排序</th>
              <th className="px-4 py-3 font-medium">状态</th>
              <th className="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {tags.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-[#64646c]">
                  暂无标签，请点击右上角“新建标签”
                </td>
              </tr>
            ) : (
              tags.map((tag) => (
                <tr key={tag.id} className="border-b border-[#e7e7eb] last:border-b-0">
                  <td className="px-4 py-3 font-medium text-[#27272a]">{tag.name}</td>
                  <td className="max-w-[260px] truncate px-4 py-3 text-[#64646c]">{tag.description || "-"}</td>
                  <td className="px-4 py-3">{tag.siteCount}</td>
                  <td className="px-4 py-3 text-[#64646c]">{tag.sortOrder}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void handleToggle(tag)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        tag.isActive ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {tag.isActive ? "已启用" : "已停用"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(tag);
                          setModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2.5 py-1 hover:border-[#b9471c] hover:text-[#b9471c]"
                      >
                        <Pencil size={12} /> 编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(tag)}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2.5 py-1 text-red-600 hover:border-red-300 hover:bg-red-50"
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

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">{editing ? "编辑标签" : "新建标签"}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#64646c]">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="grid gap-4 text-xs">
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <div className="grid gap-1.5">
                <label className="font-medium">标签名称</label>
                <input
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={editing?.name ?? ""}
                  className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                />
              </div>
              <div className="grid gap-1.5">
                <label className="font-medium">说明</label>
                <textarea
                  name="description"
                  rows={2}
                  maxLength={1000}
                  defaultValue={editing?.description ?? ""}
                  className="rounded-md border border-[#e7e7eb] p-2.5 outline-none focus:border-[#b9471c]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <label className="font-medium">排序值</label>
                  <input
                    name="sortOrder"
                    type="number"
                    defaultValue={editing?.sortOrder ?? 0}
                    className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2">
                    <input name="isActive" type="checkbox" defaultChecked={editing ? editing.isActive : true} />
                    <span>启用标签</span>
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
                  {pending ? "保存中..." : "保存"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
