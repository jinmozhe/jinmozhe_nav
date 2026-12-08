import { NextResponse } from "next/server";

import { fetchSiteDraftMetadata } from "@/features/sites";
import { AppError, getErrorMessage } from "@/shared/kernel";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
    const data = await fetchSiteDraftMetadata(String(body?.url ?? ""));
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof AppError ? error.statusCode : 400;
    return NextResponse.json(
      { ok: false, error: getErrorMessage(error, "抓取站点信息失败") },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
