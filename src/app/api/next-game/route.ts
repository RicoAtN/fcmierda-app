import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { logCmsActivity } from "@/lib/cms-logger";
import {
  getLongTermReasonKey,
  toLongTermAttendanceValue,
} from "@/lib/long-term-status";

export const dynamic = "force-dynamic";

function cleanPlayerKey(name: string): string {
  return String(name || "").replace(/^\s*#?\d+\.?\s*/, "").trim();
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const isFresh = searchParams.get("fresh") === "1" || searchParams.get("fresh") === "true";

    const [rows, ltRows] = await Promise.all([
      sql`
        SELECT id, date, kickoff, opponent, location, competition, note, attendance, created_at, updated_at
        FROM next_game
        ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
        LIMIT 1;
      `,
      sql`
        SELECT player_name, long_term_status
        FROM player_statistics
        WHERE long_term_status IS NOT NULL AND TRIM(long_term_status) != '';
      `.catch(() => []),
    ]);

    const row = rows[0];

    const rawAttendance: Record<string, string> =
      row?.attendance && typeof row.attendance === "string"
        ? JSON.parse(row.attendance)
        : row?.attendance || {};

    const attendance: Record<string, string> = { ...rawAttendance };
    const lowerToActualKey = new Map<string, string>();
    for (const k of Object.keys(attendance)) {
      lowerToActualKey.set(cleanPlayerKey(k).toLowerCase(), k);
    }

    const longTermStatuses: Record<string, string> = {};
    for (const r of ltRows as { player_name: string; long_term_status: string }[]) {
      const cleanName = cleanPlayerKey(r.player_name);
      const ltVal = toLongTermAttendanceValue(r.long_term_status);
      if (!cleanName || !ltVal) continue;

      longTermStatuses[cleanName] = r.long_term_status;
      const existingKey = lowerToActualKey.get(cleanName.toLowerCase());
      const currentVal = existingKey ? attendance[existingKey] : undefined;

      // Apply persistent long-term status when match entry is unset, unknown, or absent/lt
      if (
        !currentVal ||
        currentVal === "unknown" ||
        currentVal === "absent" ||
        currentVal.startsWith("lt:")
      ) {
        attendance[existingKey || cleanName] = ltVal;
      }
    }

    return NextResponse.json(
      {
        date: row?.date ?? "",
        kickoff: row?.kickoff ?? "",
        opponent: row?.opponent ?? "",
        location: row?.location ?? "Alexandria 66 Rotterdam",
        competition: row?.competition ?? "",
        note: row?.note ?? "",
        attendance,
        longTermStatuses,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": isFresh
            ? "no-store, max-age=0"
            : "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (err) {
    console.warn(
      "GET /api/next-game suppressed error (db offline / restricted):",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      {
        date: "",
        kickoff: "",
        opponent: "",
        location: "Alexandria 66 Rotterdam",
        competition: "",
        note: "",
        attendance: {},
        longTermStatuses: {},
        dbUnavailable: true,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      date,
      kickoff,
      opponent,
      location,
      competition,
      note,
      attendance,
      syncLongTerm,
      attendanceOnly,
      resetAttendance,
    } = body || {};

    const isAttendanceOnlyUpdate = Boolean(attendanceOnly || syncLongTerm);

    const finalAttendance: Record<string, string> = { ...(attendance || {}) };

    if (syncLongTerm) {
      // Called from PlayerAvailability page: persist any changed long-term statuses on player_statistics
      const mainPlayers = (await sql`
        SELECT player_id, player_name, long_term_status
        FROM player_statistics
        WHERE main_player IS TRUE AND player_name IS NOT NULL;
      `.catch(() => [])) as {
        player_id: number;
        player_name: string;
        long_term_status: string | null;
      }[];

      const incomingByLower = new Map<string, string>();
      for (const [k, v] of Object.entries(finalAttendance)) {
        incomingByLower.set(cleanPlayerKey(k).toLowerCase(), String(v || "unknown"));
      }

      for (const mp of mainPlayers) {
        const cleanName = cleanPlayerKey(mp.player_name);
        const incomingStatus = incomingByLower.get(cleanName.toLowerCase());
        if (incomingStatus === undefined) continue;

        const desiredLt = getLongTermReasonKey(incomingStatus);
        const currentLt = getLongTermReasonKey(mp.long_term_status);

        if (desiredLt !== currentLt) {
          await sql`
            UPDATE player_statistics
            SET long_term_status = ${desiredLt}
            WHERE player_id = ${mp.player_id};
          `;
        }
      }
    } else {
      // Called from NextGameDetails (fixture creation / reset): ensure long-term statuses survive resets
      const ltRows = (await sql`
        SELECT player_name, long_term_status
        FROM player_statistics
        WHERE long_term_status IS NOT NULL AND TRIM(long_term_status) != '';
      `.catch(() => [])) as { player_name: string; long_term_status: string }[];

      const lowerToKey = new Map<string, string>();
      for (const k of Object.keys(finalAttendance)) {
        lowerToKey.set(cleanPlayerKey(k).toLowerCase(), k);
      }

      for (const r of ltRows) {
        const cleanName = cleanPlayerKey(r.player_name);
        const ltVal = toLongTermAttendanceValue(r.long_term_status);
        if (!cleanName || !ltVal) continue;

        const targetKey = lowerToKey.get(cleanName.toLowerCase()) || cleanName;
        const current = finalAttendance[targetKey];

        if (resetAttendance || !current || current === "unknown") {
          finalAttendance[targetKey] = ltVal;
        }
      }
    }

    let logDetails = {
      date,
      kickoff,
      opponent,
      location,
      competition,
      attendance_count: Object.keys(finalAttendance).length,
    };

    if (isAttendanceOnlyUpdate) {
      // Attendance tracker MUST ONLY update attendance & updated_at, never overwriting opponent/date/kickoff with stale cached client state
      const updatedRows = await sql`
        WITH latest AS (
          SELECT id
          FROM next_game
          ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
          LIMIT 1
        )
        UPDATE next_game
        SET
          attendance = ${JSON.stringify(finalAttendance)}::jsonb,
          updated_at = NOW()
        WHERE id IN (SELECT id FROM latest)
        RETURNING date, kickoff, opponent, location, competition;
      `;

      if (updatedRows.length > 0) {
        const cur = updatedRows[0];
        logDetails = {
          date: cur.date,
          kickoff: cur.kickoff,
          opponent: cur.opponent,
          location: cur.location,
          competition: cur.competition,
          attendance_count: Object.keys(finalAttendance).length,
        };
      } else {
        await sql`
          INSERT INTO next_game (date, kickoff, opponent, location, competition, note, attendance, created_at, updated_at)
          VALUES (
            ${date}, ${kickoff}, ${opponent}, ${location}, ${competition}, ${note},
            ${JSON.stringify(finalAttendance)}::jsonb,
            NOW(), NOW()
          );
        `;
      }
    } else {
      await sql`
        WITH latest AS (
          SELECT id
          FROM next_game
          ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
          LIMIT 1
        ),
        updated AS (
          UPDATE next_game
          SET
            date = ${date},
            kickoff = ${kickoff},
            opponent = ${opponent},
            location = ${location},
            competition = ${competition},
            note = ${note},
            attendance = ${JSON.stringify(finalAttendance)}::jsonb,
            updated_at = NOW()
          WHERE id IN (SELECT id FROM latest)
          RETURNING id
        )
        INSERT INTO next_game (date, kickoff, opponent, location, competition, note, attendance, created_at, updated_at)
        SELECT
          ${date}, ${kickoff}, ${opponent}, ${location}, ${competition}, ${note},
          ${JSON.stringify(finalAttendance)}::jsonb,
          NOW(), NOW()
        WHERE NOT EXISTS (SELECT 1 FROM updated);
      `;
    }

    // Log CMS Activity
    await logCmsActivity({
      action_type: "UPDATE",
      module: isAttendanceOnlyUpdate ? "attendance" : "next_game",
      entity_title: isAttendanceOnlyUpdate
        ? `Squad Availability${logDetails.opponent ? ` (${logDetails.opponent})` : ""}`
        : logDetails.opponent
        ? `Next Match vs ${logDetails.opponent}`
        : "Next Match Details",
      details: logDetails,
      req,
    });

    try {
      const { revalidatePath, revalidateTag } = await import("next/cache");
      revalidateTag("fixtures", "max");
      revalidateTag("players", "max");
      revalidatePath("/fixtures");
      revalidatePath("/");
    } catch {
      // ignore
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error("POST /api/next-game failed", err);
    return NextResponse.json({ ok: false, error: "Failed to save next game" }, { status: 500 });
  }
}
