import { NextRequest, NextResponse } from "next/server";
import { getPlatformResources } from "@/lib/platform-resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = req.cookies.get("admin_session")?.value;
  if (session !== "authenticated") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getPlatformResources();
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err) {
    console.error("[GET /api/cms/resources] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load platform resources" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

