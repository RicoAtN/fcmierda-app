import { NextResponse } from "next/server";
import { finalizeExpiredMotmVotesIfNeeded } from "@/lib/motm-voting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const finalizedMatchIds = await finalizeExpiredMotmVotesIfNeeded();
    return NextResponse.json(
      {
        ok: true,
        finalizedCount: finalizedMatchIds.length,
        finalizedMatchIds,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/motm/finalize-due] Error:", err);
    return NextResponse.json(
      { ok: false, error: "Could not finalize due MOTM votes" },
      { status: 500 }
    );
  }
}
