"use client";

import { Lock, LogIn } from "lucide-react";
import { useActionState } from "react";

import { loginAction } from "../actions";

export function SomanLoginView() {
  const [state, formAction, pending] = useActionState(loginAction, undefined);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#fcfcfc] px-4">
      <div className="w-full max-w-sm rounded-xl border border-[#e7e7eb] bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-[#fff2eb] text-[#b9471c]">
            <Lock size={20} />
          </span>
          <div>
            <h1 className="text-lg font-bold text-[#27272a]">管理控制台</h1>
            <p className="text-xs text-[#64646c]">验证管理员凭据以解锁管理与私密内容</p>
          </div>
        </div>

        <form action={formAction} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="username" className="text-xs font-medium text-[#27272a]">
              用户名
            </label>
            <input
              id="username"
              name="username"
              type="text"
              required
              autoComplete="username"
              defaultValue="soman"
              className="h-10 rounded-md border border-[#e7e7eb] px-3 text-sm outline-none focus:border-[#b9471c]"
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="password" className="text-xs font-medium text-[#27272a]">
              密码
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className="h-10 rounded-md border border-[#e7e7eb] px-3 text-sm outline-none focus:border-[#b9471c]"
            />
          </div>

          {state && !state.ok ? (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {state.error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={pending}
            className="mt-1 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#b9471c] px-4 text-sm font-medium text-white transition hover:bg-[#9c3a16] disabled:opacity-60"
          >
            <LogIn size={16} />
            <span>{pending ? "正在登录..." : "登录"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
