import fs from "node:fs/promises";

import { NextResponse } from "next/server";

import { verifyLogoReadable } from "@/features/sites";
import { resolveLogoFile } from "@/platform/storage";
import { AppError } from "@/shared/kernel";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string; size: string }> },
) {
  const { key, size } = await context.params;
  const parsedSize = size === "64" ? 64 : size === "128" ? 128 : null;
  if (!parsedSize) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  try {
    const allowed = await verifyLogoReadable(key);
    if (!allowed) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }
    const filePath = resolveLogoFile(key, parsedSize);
    const buffer = await fs.readFile(filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    const errCode = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (errCode === "ENOENT") {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }
    console.error("[api/logos] 读取站点图标异常:", { key, size: parsedSize, error });
    return NextResponse.json({ error: "图标读取失败" }, { status: 500 });
  }
}
