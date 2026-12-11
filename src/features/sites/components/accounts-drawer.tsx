"use client";

import { KeyRound, Pencil, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  deleteAccountAction,
  deletePrivateAccountAction,
  saveAccountAction,
  savePrivateAccountAction,
  toggleAccountAction,
  togglePrivateAccountAction,
} from "../actions";
import type { ManagedAccountRecord } from "../types";

export function AccountsDrawer({
  site,
  mode = "site",
  onClose,
}: {
  site: { id: string; name: string; url: string };
  mode?: "site" | "private";
  onClose: () => void;
}) {
  const apiUrl =
    mode === "private"
      ? `/api/soman/private-sites/${encodeURIComponent(site.id)}/accounts`
      : `/api/soman/sites/${encodeURIComponent(site.id)}/accounts`;

  const [accounts, setAccounts] = useState<ManagedAccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<ManagedAccountRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const refreshAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl, { cache: "no-store" });
      const data = (await res.json()) as { ok: boolean; accounts?: ManagedAccountRecord[]; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "加载账号失败");
      setAccounts(data.accounts ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载账号失败");
    } finally {
      setLoading(false);
    }
  }, [apiUrl]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json()) as { ok: boolean; accounts?: ManagedAccountRecord[]; error?: string };
        if (!res.ok || !data.ok) throw new Error(data.error ?? "加载账号失败");
        setAccounts(data.accounts ?? []);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "加载账号失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [apiUrl]);

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const formData = new FormData(e.currentTarget);
    const res =
      mode === "private"
        ? await savePrivateAccountAction(site.id, undefined, formData)
        : await saveAccountAction(site.id, undefined, formData);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(res.message ?? "已保存");
    setFormOpen(false);
    setEditing(null);
    await refreshAccounts();
  }

  async function handleToggle(account: ManagedAccountRecord) {
    const res =
      mode === "private"
        ? await togglePrivateAccountAction(site.id, account.id, !account.isActive)
        : await toggleAccountAction(site.id, account.id, !account.isActive);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(res.message ?? "状态已更新");
    await refreshAccounts();
  }

  async function handleDelete(account: ManagedAccountRecord) {
    if (!window.confirm(`确定要物理删除账号“${account.username || "未命名"}”吗？`)) return;
    const res =
      mode === "private"
        ? await deletePrivateAccountAction(site.id, account.id)
        : await deleteAccountAction(site.id, account.id);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(res.message ?? "已删除");
    await refreshAccounts();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="flex h-dvh w-full max-w-xl flex-col bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#e7e7eb] px-5 py-4">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound size={17} className="shrink-0 text-[#b9471c]" />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold">{site.name} · 外网账号资料</h2>
              <p className="truncate text-[11px] text-[#64646c]">{site.url}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-[#64646c]">
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-5 text-xs">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-[#64646c]">共 {accounts.length} 条记录（仅管理员登录后可见）</span>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-md bg-[#b9471c] px-3 text-white hover:bg-[#9c3a16]"
            >
              <Plus size={14} /> 添加账号
            </button>
          </div>

          {error ? <p className="mb-3 rounded bg-red-50 px-3 py-2 text-red-700">{error}</p> : null}
          {notice ? <p className="mb-3 rounded bg-emerald-50 px-3 py-2 text-emerald-800">{notice}</p> : null}

          {formOpen ? (
            <form
              key={editing?.id ?? "new"}
              onSubmit={handleSave}
              className="mb-5 grid gap-3 rounded-lg border border-[#b9471c]/30 bg-[#fff9f6] p-4"
            >
              {editing ? <input type="hidden" name="accountId" value={editing.id} /> : null}
              <div className="flex items-center justify-between">
                <strong className="text-sm">{editing ? "编辑账号资料" : "新增账号资料"}</strong>
                <button type="button" onClick={() => setFormOpen(false)} className="text-[#64646c]">
                  <X size={15} />
                </button>
              </div>
              <div className="grid gap-1">
                <label className="font-medium">
                  用户名 <span className="text-red-600">*</span>
                </label>
                <input
                  name="username"
                  required
                  defaultValue={editing?.username ?? ""}
                  placeholder="登录用户名或手机号/邮箱"
                  className="h-8 rounded border border-[#e7e7eb] bg-white px-2.5 outline-none focus:border-[#b9471c]"
                />
              </div>
              <div className="grid gap-1">
                <label className="font-medium">
                  密码（按明文保存） <span className="text-red-600">*</span>
                </label>
                <input
                  name="password"
                  required
                  defaultValue={editing?.password ?? ""}
                  className="h-8 rounded border border-[#e7e7eb] bg-white px-2.5 outline-none focus:border-[#b9471c]"
                />
              </div>
              <div className="grid gap-1">
                <label className="font-medium">邮箱（选填）</label>
                <input
                  name="email"
                  type="email"
                  maxLength={320}
                  defaultValue={editing?.email ?? ""}
                  placeholder="绑定邮箱，便于找回或重置密码"
                  className="h-8 rounded border border-[#e7e7eb] bg-white px-2.5 outline-none focus:border-[#b9471c]"
                />
              </div>
              <div className="grid gap-1">
                <label className="font-medium">备注（选填）</label>
                <textarea
                  name="notes"
                  rows={2}
                  defaultValue={editing?.notes ?? ""}
                  className="rounded border border-[#e7e7eb] bg-white p-2 outline-none focus:border-[#b9471c]"
                />
              </div>
              <div>
                <label className="inline-flex items-center gap-2">
                  <input name="isActive" type="checkbox" defaultChecked={editing ? editing.isActive : true} />
                  <span>启用状态</span>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="h-8 rounded border border-[#e7e7eb] bg-white px-3"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-8 rounded bg-[#b9471c] px-4 font-medium text-white disabled:opacity-60"
                >
                  {submitting ? "保存中..." : "保存"}
                </button>
              </div>
            </form>
          ) : null}

          {loading ? (
            <p className="py-8 text-center text-[#64646c]">正在加载...</p>
          ) : accounts.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#e7e7eb] py-10 text-center text-[#64646c]">
              暂无外网账号资料
            </p>
          ) : (
            <div className="grid gap-3">
              {accounts.map((acc) => (
                <div key={acc.id} className="rounded-lg border border-[#e7e7eb] p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="break-all font-semibold text-[#27272a]">{acc.username}</span>
                      <button
                        type="button"
                        onClick={() => void handleToggle(acc)}
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          acc.isActive ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"
                        }`}
                      >
                        {acc.isActive ? "已启用" : "已停用"}
                      </button>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(acc);
                          setFormOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 hover:border-[#b9471c] hover:text-[#b9471c]"
                      >
                        <Pencil size={11} /> 编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(acc)}
                        className="inline-flex items-center gap-1 rounded border border-[#e7e7eb] px-2 py-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={11} /> 删除
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-1 text-[#64646c]">
                    {acc.password ? (
                      <div>
                        <span className="font-medium text-[#27272a]">密码：</span>
                        <span className="break-all font-mono">{acc.password}</span>
                      </div>
                    ) : null}
                    {acc.email ? (
                      <div>
                        <span className="font-medium text-[#27272a]">邮箱：</span>
                        <span className="break-all">{acc.email}</span>
                      </div>
                    ) : null}
                    {acc.notes ? (
                      <div>
                        <span className="font-medium text-[#27272a]">备注：</span>
                        <span className="whitespace-pre-wrap break-all">{acc.notes}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
