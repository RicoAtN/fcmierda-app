import { NextRequest, NextResponse } from "next/server";
import { getMatchMotmStatus, getMotmSettings } from "@/lib/motm-voting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const matchIdParam = searchParams.get("matchId");
    const candidatePin = searchParams.get("pin");

    if (!matchIdParam) {
      return NextResponse.json(
        { error: "matchId parameter is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const matchId = Number(matchIdParam);
    if (!Number.isInteger(matchId) || matchId <= 0) {
      return NextResponse.json(
        { error: "Invalid matchId." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const isAdmin = req.cookies.get("admin_session")?.value === "authenticated";
    const status = await getMatchMotmStatus(matchId, { isAdmin, candidatePin });

    if (!status) {
      return NextResponse.json(
        { error: "Match not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Cache closed public results on Vercel Edge CDN to protect Neon Free Tier
    const canEdgeCache = !isAdmin && !candidatePin && !status.votingOpen;
    return NextResponse.json(status, {
      headers: {
        "Cache-Control": canEdgeCache
          ? "public, s-maxage=120, stale-while-revalidate=600"
          : "no-store, max-age=0",
      },
    });
  } catch (err) {
    console.error("[GET /api/motm] Error:", err);
    return NextResponse.json(
      { error: "Could not load Man of the Match voting status." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

/**
 * POST /api/motm — Lightweight 4-digit PIN verification endpoint
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const pin = String(body?.pin || "").trim();

    if (!/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { valid: false, error: "Please enter a valid 4-digit PIN code." },
        { status: 400 }
      );
    }

    const settings = await getMotmSettings();
    if (pin !== settings.pinCode) {
      return NextResponse.json(
        {
          valid: false,
          error:
            "Incorrect PIN code. Contact one of the team admins (Jordy, Alon, Victor, or Rico) if you don't know it.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ valid: true });
  } catch (err) {
    console.error("[POST /api/motm] Error:", err);
    return NextResponse.json(
      { valid: false, error: "Could not verify PIN code." },
      { status: 500 }
    );
  }
}
