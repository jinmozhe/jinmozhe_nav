import { NextResponse } from "next/server";

import { checkSystemReadiness } from "@/platform/health";

export const dynamic = "force-dynamic";

export function GET() {
  try {
    checkSystemReadiness();
    return NextResponse.json({ status: "ready" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      {
        status: "not_ready",
        reason: error instanceof Error ? error.message : "unknown",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
