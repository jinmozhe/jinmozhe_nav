"use client";

import { Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import { deleteCategoryAction, saveCategoryAction, toggleCategoryAction } from "../actions";
import type { CategoryWithCount } from "../types";
import { CATEGORY_ICON_KEYS, CATEGORY_ICON_LABELS } from "@/shared/constants/category-icons";
import { CategoryIcon } from "@/shared/ui";

export function CategoriesManager({ categories }: { categories: CategoryWithCount[] }) {
  const [editing, setEditing] = useState<CategoryWithCount | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedIcon, setSelectedIcon] = useState<string>("");
  const [iconFilter, setIconFilter] = useState("");
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setFormError(null);
    const res = await saveCategoryAction(undefined, new FormData(e.currentTarget));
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
    setEditing(null);
    setSelectedIcon("");
    setIconFilter("");
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(item: CategoryWithCount) {
    setEditing(item);
    setSelectedIcon(item.iconKey ?? "");
    setIconFilter("");
    setFormError(null);
    setModalOpen(true);
  }

  async function handleToggle(item: CategoryWithCount) {
    const res = await toggleCategoryAction(item.id, !item.isActive);
    setNotice(res.ok ? { ok: true, text: res.message ?? "状态已更新" } : { ok: false, text: res.error });
  }

  async function handleDelete(item: CategoryWithCount) {
    if (!window.confirm(`确定要永久删除分类“${item.name}”吗？`)) return;
    const res = await deleteCategoryAction(item.id);
    setNotice(res.ok ? { ok: true, text: res.message ?? "已删除" } : { ok: false, text: res.error });
  }

  const visibleIcons = CATEGORY_ICON_KEYS.filter((key) => {
    const keyword = iconFilter.trim().toLowerCase();
    if (!keyword) return true;
    return key.includes(keyword) || CATEGORY_ICON_LABELS[key].includes(keyword);
  });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7e7eb] bg-white p-4">
        <div>
          <h1 className="text-base font-bold">一级分类管理</h1>
          <p className="mt-0.5 text-xs text-[#64646c]">共 {categories.length} 个分类，停用或仅登录可见可即时控制前台显示范围</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#b9471c] px-4 text-xs font-medium text-white hover:bg-[#9c3a16]"
        >
          <Plus size={15} />
          <span>新建分类</span>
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
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#e7e7eb] bg-[#fafafa] text-[#64646c]">
              <th className="px-4 py-3 font-medium">分类</th>
              <th className="px-4 py-3 font-medium">说明</th>
              <th className="px-4 py-3 font-medium">站点数</th>
              <th className="px-4 py-3 font-medium">可见范围</th>
              <th className="px-4 py-3 font-medium">排序</th>
              <th className="px-4 py-3 font-medium">启用状态</th>
              <th className="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {categories.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-[#64646c]">
                  暂无分类，请点击右上角“新建分类”
                </td>
              </tr>
            ) : (
              categories.map((cat) => (
                <tr key={cat.id} className="border-b border-[#e7e7eb] last:border-b-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-medium text-[#27272a]">
                      <span className="grid size-7 place-items-center rounded bg-[#fff2eb] text-[#b9471c]">
                        <CategoryIcon value={cat.iconKey} size={15} />
                      </span>
                      <span>{cat.name}</span>
                    </div>
                  </td>
                  <td className="max-w-[260px] truncate px-4 py-3 text-[#64646c]" title={cat.description}>
                    {cat.description || "-"}
                  </td>
                  <td className="px-4 py-3 text-[#27272a]">{cat.siteCount}</td>
                  <td className="px-4 py-3">
                    {cat.requiresLogin ? (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-amber-800">
                        <Lock size={11} /> 仅登录后可见
                      </span>
                    ) : (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">公开</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#64646c]">{cat.sortOrder}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void handleToggle(cat)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        cat.isActive ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {cat.isActive ? "已启用" : "已停用"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(cat)}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2.5 py-1 hover:border-[#b9471c] hover:text-[#b9471c]"
                      >
                        <Pencil size={12} /> 编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(cat)}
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
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">{editing ? "编辑分类" : "新建分类"}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#64646c]">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="grid gap-4 text-xs">
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <input type="hidden" name="iconKey" value={selectedIcon} />

              <div className="grid gap-1.5">
                <label className="font-medium">分类名称</label>
                <input
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={editing?.name ?? ""}
                  className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                />
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-medium">内置图标（可选，未选显示默认文件夹）</label>
                  {selectedIcon ? (
                    <button
                      type="button"
                      onClick={() => setSelectedIcon("")}
                      className="text-[11px] text-[#b9471c] hover:underline"
                    >
                      清除图标
                    </button>
                  ) : null}
                </div>
                <input
                  type="text"
                  placeholder="搜索图标名称或英文标识..."
                  value={iconFilter}
                  onChange={(e) => setIconFilter(e.target.value)}
                  className="h-8 rounded-md border border-[#e7e7eb] px-2.5 text-xs outline-none focus:border-[#b9471c]"
                />
                <div className="grid max-h-40 grid-cols-5 gap-2 overflow-y-auto rounded-md border border-[#e7e7eb] p-2">
                  {visibleIcons.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedIcon(key)}
                      title={CATEGORY_ICON_LABELS[key]}
                      className={`flex flex-col items-center gap-1 rounded p-2 transition ${
                        selectedIcon === key
                          ? "border border-[#b9471c] bg-[#fff2eb] text-[#b9471c]"
                          : "border border-transparent hover:bg-[#f4f5f6]"
                      }`}
                    >
                      <CategoryIcon value={key} size={18} />
                      <span className="truncate text-[10px]">{CATEGORY_ICON_LABELS[key]}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-1.5">
                <label className="font-medium">分类说明</label>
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
                  <label className="font-medium">排序值（越小越靠前）</label>
                  <input
                    name="sortOrder"
                    type="number"
                    defaultValue={editing?.sortOrder ?? 0}
                    className="h-9 rounded-md border border-[#e7e7eb] px-3 outline-none focus:border-[#b9471c]"
                  />
                </div>
                <div className="flex flex-col justify-end gap-2 pb-1">
                  <label className="inline-flex items-center gap-2">
                    <input name="isActive" type="checkbox" defaultChecked={editing ? editing.isActive : true} />
                    <span>启用分类</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      name="requiresLogin"
                      type="checkbox"
                      defaultChecked={editing ? editing.requiresLogin : false}
                    />
                    <span>仅管理员登录后可见</span>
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
