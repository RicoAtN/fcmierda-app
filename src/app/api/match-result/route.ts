import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { logCmsActivity } from "@/lib/cms-logger";
import { toLongTermAttendanceValue } from "@/lib/long-term-status";
import {
  computeMotmVotingDeadline,
  finalizeExpiredMotmVotesIfNeeded,
  normalizePersonKey,
  updateMotmPinCode,
} from "@/lib/motm-voting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveCanonicalPlayerName(rawName: string): Promise<string> {
  const trimmed = String(rawName || "").trim();
  if (!trimmed) return "";
  try {
    const rows = (await sql`
      SELECT player_name
      FROM player_statistics
      WHERE player_name IS NOT NULL
    `) as { player_name: string }[];
    const key = normalizePersonKey(trimmed);
    const matched = rows.find((r) => normalizePersonKey(r.player_name) === key);
    return matched ? String(matched.player_name).trim() : trimmed;
  } catch {
    return trimmed;
  }
}

// GET: Fetch latest match result or all results if ?all=true
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const wantAll = searchParams.get("all") === "true";

    let rows = wantAll
      ? ((await sql`SELECT * FROM match_result ORDER BY id DESC`) as any[])
      : ((await sql`SELECT * FROM match_result ORDER BY id DESC LIMIT 1`) as any[]);

    // Lazy-finalize only if any returned match has an open vote past its deadline (zero extra DB queries otherwise)
    const nowMs = Date.now();
    const hasDueOpenVote = rows.some(
      (r) =>
        r.motm_voting_open &&
        r.motm_voting_ends_at &&
        new Date(r.motm_voting_ends_at).getTime() <= nowMs
    );

    if (hasDueOpenVote) {
      await finalizeExpiredMotmVotesIfNeeded();
      rows = wantAll
        ? ((await sql`SELECT * FROM match_result ORDER BY id DESC`) as any[])
        : ((await sql`SELECT * FROM match_result ORDER BY id DESC LIMIT 1`) as any[]);
    }

    if (wantAll) {
      return NextResponse.json(rows || [], {
        headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60" },
      });
    }
    return NextResponse.json(rows[0] || {}, {
      headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60" },
    });
  } catch (e) {
    console.error("GET /api/match-result error:", e);
    return NextResponse.json(req.nextUrl.searchParams.get("all") === "true" ? [] : {});
  }
}

// POST: Save new match result
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Optional inline update of persistent 4-digit MOTM PIN if passed by admin
    if (body.motmPinCode && /^\d{4}$/.test(String(body.motmPinCode).trim())) {
      await updateMotmPinCode(String(body.motmPinCode).trim(), undefined, req).catch((err) => {
        console.warn("Could not update MOTM PIN inline:", err);
      });
    }

    const motmVotingEnabled = body.motmVotingEnabled !== false;
    const rawManualMotm = String(
      body.fcmierda_man_of_the_match || body.fcmierdaManOfTheMatch || ""
    ).trim();
    const canonicalManualMotm = rawManualMotm
      ? await resolveCanonicalPlayerName(rawManualMotm)
      : "";

    const hasManualOverride = canonicalManualMotm.length > 0;
    const votingEndsAt = motmVotingEnabled
      ? computeMotmVotingDeadline(
          body.motmDeadlinePreset || "next_day_12",
          body.motmCustomEndsAt || null
        ).toISOString()
      : null;

    const rows = await sql`
      INSERT INTO match_result 
        (
          date,
          opponent,
          location,
          competition,
          attendance,
          support_coach,
          goals_fcmierda,
          goals_opponent,
          game_result,
          goal_scorers,
          timestamp,
          youtube,
          fcmierda_man_of_the_match,
          match_summary,
          motm_voting_enabled,
          motm_voting_open,
          motm_voting_ends_at,
          motm_admin_override,
          motm_announced_at
        )
      VALUES (
        ${body.date || ""},
        ${body.opponent || ""},
        ${body.location || ""},
        ${body.competition || ""},
        ${JSON.stringify(body.attendance || [])}::jsonb,
        ${JSON.stringify(body.supportCoach || body.support_coach || [])}::jsonb,
        ${body.goalsFCMierda ?? body.goals_fcmierda ?? 0},
        ${body.goalsOpponent ?? body.goals_opponent ?? 0},
        ${body.gameResult || body.game_result || ""},
        ${JSON.stringify(body.goalScorers || body.goal_scorers || [])}::jsonb,
        ${body.timestamp || ""},
        ${body.youtube || ""},
        ${canonicalManualMotm},
        ${body.match_summary || body.matchSummary || ""},
        ${motmVotingEnabled},
        ${motmVotingEnabled},
        ${votingEndsAt},
        ${hasManualOverride},
        ${hasManualOverride ? new Date().toISOString() : null}
      )
      RETURNING id
    `;
    const newId = rows[0]?.id;

    // Automatically reset the upcoming fixture to TBD (opponent, date & kickoff unknown) after posting a new result
    const shouldResetNextGame = body.resetNextGameToTbd !== false;
    let nextGameReset = false;
    let preservedLongTermCount = 0;
    let resetPlayerCount = 0;

    if (shouldResetNextGame) {
      try {
        // Fetch all main squad players + anyone with an active long-term status
        const squadRows = (await sql`
          SELECT player_name, long_term_status, main_player
          FROM player_statistics
          WHERE player_name IS NOT NULL
            AND (
              main_player IS TRUE
              OR (long_term_status IS NOT NULL AND TRIM(long_term_status) != '')
            );
        `) as { player_name: string; long_term_status: string | null; main_player: boolean | null }[];

        const resetAttendance: Record<string, string> = {};
        for (const r of squadRows) {
          const cleanName = String(r.player_name || "").replace(/^\s*#?\d+\.?\s*/, "").trim();
          if (!cleanName) continue;
          const ltVal = toLongTermAttendanceValue(r.long_term_status);
          if (ltVal) {
            resetAttendance[cleanName] = ltVal;
            preservedLongTermCount++;
          } else if (r.main_player) {
            resetAttendance[cleanName] = "unknown";
            resetPlayerCount++;
          }
        }

        const updatedNextGame = (await sql`
          WITH latest AS (
            SELECT id
            FROM next_game
            ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
            LIMIT 1
          )
          UPDATE next_game
          SET
            date = 'TBD',
            kickoff = 'TBD',
            opponent = 'To be announced soon',
            note = '',
            attendance = ${JSON.stringify(resetAttendance)}::jsonb,
            updated_at = NOW()
          WHERE id IN (SELECT id FROM latest)
          RETURNING id;
        `) as { id: number }[];

        nextGameReset = updatedNextGame.length > 0;
      } catch (resetErr) {
        console.error("Failed to auto-reset next_game to TBD after match result:", resetErr);
      }
    }

    // Log Activity
    const goalsFc = body.goalsFCMierda ?? body.goals_fcmierda ?? 0;
    const goalsOpp = body.goalsOpponent ?? body.goals_opponent ?? 0;
    const opponentName = body.opponent || "Opponent";
    await logCmsActivity({
      action_type: "CREATE",
      module: "match_result",
      entity_id: newId,
      entity_title: `Match Result vs ${opponentName} (${goalsFc}-${goalsOpp})`,
      details: {
        date: body.date,
        opponent: opponentName,
        score: `${goalsFc} - ${goalsOpp}`,
        motm: canonicalManualMotm || (motmVotingEnabled ? "Team Voting Open" : ""),
        motm_voting_enabled: motmVotingEnabled,
        motm_voting_ends_at: votingEndsAt,
        competition: body.competition,
        next_game_reset_to_tbd: nextGameReset,
        preserved_long_term_absences: preservedLongTermCount,
      },
      req,
    });

    try {
      const { revalidatePath, revalidateTag } = await import("next/cache");
      revalidateTag("results", "max");
      revalidateTag("fixtures", "max");
      revalidateTag("players", "max");
      revalidatePath("/results");
      revalidatePath("/fixtures");
      revalidatePath("/cms/nextgamedetails");
      revalidatePath("/cms/nextgameplayeravailability");
      revalidatePath("/team");
      revalidatePath("/statistics");
      revalidatePath("/");
    } catch {
      // ignore
    }

    return NextResponse.json({
      success: true,
      id: newId,
      motmVotingEnabled,
      motmVotingEndsAt: votingEndsAt,
      nextGameReset,
      resetPlayerCount,
      preservedLongTermCount,
    });
  } catch (e) {
    console.error("POST /api/match-result error:", e);
    return NextResponse.json({ success: false, error: String(e) }, { status: 500 });
  }
}

// PUT: Update existing match result (preserves all motm_votes records permanently)
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const existingRows = (await sql`
      SELECT
        fcmierda_man_of_the_match,
        motm_voting_enabled,
        motm_voting_open,
        motm_admin_override
      FROM match_result
      WHERE id = ${body.id}
      LIMIT 1
    `) as any[];

    const existing = existingRows[0] || {};
    const rawIncomingMotm = String(
      body.fcmierda_man_of_the_match ?? body.fcmierdaManOfTheMatch ?? ""
    ).trim();
    const canonicalMotm = rawIncomingMotm
      ? await resolveCanonicalPlayerName(rawIncomingMotm)
      : "";

    const prevMotm = String(existing.fcmierda_man_of_the_match || "").trim();
    const motmWasChangedManually =
      normalizePersonKey(canonicalMotm) !== normalizePersonKey(prevMotm);

    let nextAdminOverride = Boolean(existing.motm_admin_override);
    if (typeof body.motmAdminOverride === "boolean") {
      nextAdminOverride = body.motmAdminOverride;
    } else if (motmWasChangedManually) {
      nextAdminOverride = canonicalMotm.length > 0;
    }

    await sql`
      UPDATE match_result SET
        date = ${body.date || ""},
        opponent = ${body.opponent || ""},
        location = ${body.location || ""},
        competition = ${body.competition || ""},
        attendance = ${JSON.stringify(body.attendance || [])}::jsonb,
        support_coach = ${JSON.stringify(body.support_coach || body.supportCoach || [])}::jsonb,
        goals_fcmierda = ${body.goals_fcmierda ?? body.goalsFCMierda ?? 0},
        goals_opponent = ${body.goals_opponent ?? body.goalsOpponent ?? 0},
        game_result = ${body.gameResult || body.game_result || ""},
        goal_scorers = ${JSON.stringify(body.goal_scorers || body.goalScorers || [])}::jsonb,
        lastEdited = ${body.lastEdited || ""},
        fcmierda_man_of_the_match = ${canonicalMotm},
        motm_admin_override = ${nextAdminOverride},
        youtube = ${body.youtube || ""},
        match_summary = ${body.match_summary || body.matchSummary || ""}
      WHERE id = ${body.id}
    `;

    // Log Activity
    const goalsFc = body.goals_fcmierda ?? body.goalsFCMierda ?? 0;
    const goalsOpp = body.goals_opponent ?? body.goalsOpponent ?? 0;
    const opponentName = body.opponent || "Opponent";
    await logCmsActivity({
      action_type: "UPDATE",
      module: "match_result",
      entity_id: body.id,
      entity_title: `Edited Match Result vs ${opponentName} (${goalsFc}-${goalsOpp})`,
      details: {
        date: body.date,
        opponent: opponentName,
        score: `${goalsFc} - ${goalsOpp}`,
        motm: canonicalMotm,
        motm_admin_override: nextAdminOverride,
        competition: body.competition,
      },
      req,
    });

    try {
      const { revalidatePath, revalidateTag } = await import("next/cache");
      revalidateTag("results", "max");
      revalidateTag("fixtures", "max");
      revalidateTag("players", "max");
      revalidatePath("/results");
      revalidatePath("/fixtures");
      revalidatePath("/team");
      revalidatePath("/statistics");
      revalidatePath("/");
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("PUT /api/match-result error:", e);
    return NextResponse.json({ success: false, error: String(e) }, { status: 500 });
  }
}
