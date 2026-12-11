import { NextResponse } from "next/server";

import { getAdminPrivateSiteAccounts } from "@/features/sites";
import { AppError, getErrorMessage } from "@/shared/kernel";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const accounts = await getAdminPrivateSiteAccounts(id);
    return NextResponse.json({ ok: true, accounts }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof AppError ? error.statusCode : 401;
    return NextResponse.json(
      { ok: false, error: getErrorMessage(error, "无法获取账号资料") },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
