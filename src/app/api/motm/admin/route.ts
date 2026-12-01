import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { logCmsActivity } from "@/lib/cms-logger";
import {
  computeMotmVotingDeadline,
  finalizeMatchMotmVoting,
  getMatchMotmStatus,
  getMotmSettings,
  updateMotmPinCode,
} from "@/lib/motm-voting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedAdmin(req: NextRequest): boolean {
  return req.cookies.get("admin_session")?.value === "authenticated";
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const settings = await getMotmSettings();
    return NextResponse.json(settings, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err) {
    console.error("[GET /api/motm/admin] Error:", err);
    return NextResponse.json(
      { error: "Could not load MOTM settings." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");

    if (action === "update_pin") {
      const updatedPin = await updateMotmPinCode(body?.pinCode, undefined, req);
      return NextResponse.json({ success: true, pinCode: updatedPin });
    }

    if (action === "close_now") {
      const matchId = Number(body?.matchId);
      if (!Number.isInteger(matchId) || matchId <= 0) {
        return NextResponse.json({ error: "Invalid matchId." }, { status: 400 });
      }
      const fin = await finalizeMatchMotmVoting(matchId, "admin_close");
      const status = await getMatchMotmStatus(matchId, { isAdmin: true });
      return NextResponse.json({
        success: true,
        finalized: fin.finalized,
        winner: fin.winner,
        status,
      });
    }

    if (action === "reopen") {
      const matchId = Number(body?.matchId);
      if (!Number.isInteger(matchId) || matchId <= 0) {
        return NextResponse.json({ error: "Invalid matchId." }, { status: 400 });
      }
      const deadline = computeMotmVotingDeadline(
        body?.preset || "next_day_12",
        body?.customEndsAt || null
      );

      await sql`
        UPDATE match_result
        SET
          motm_voting_enabled = TRUE,
          motm_voting_open = TRUE,
          motm_voting_ends_at = ${deadline.toISOString()}
        WHERE id = ${matchId}
      `;

      await logCmsActivity({
        action_type: "UPDATE",
        module: "motm_voting",
        entity_id: matchId,
        entity_title: `Reopened Man of the Match voting (match #${matchId})`,
        details: { votingEndsAt: deadline.toISOString() },
        req,
      });

      try {
        const { revalidatePath, revalidateTag } = await import("next/cache");
        revalidateTag("results", "max");
        revalidatePath("/results");
      } catch {
        // ignore
      }

      const status = await getMatchMotmStatus(matchId, { isAdmin: true });
      return NextResponse.json({ success: true, status });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/motm/admin] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Action failed." },
      { status: 400 }
    );
  }
}
