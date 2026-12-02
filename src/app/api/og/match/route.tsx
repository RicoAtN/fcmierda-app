import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

let cachedLogoDataUri: string | null = null;

function getLogoDataUri(): string | null {
  if (cachedLogoDataUri !== null) return cachedLogoDataUri;
  try {
    const logoPath = path.join(process.cwd(), "public", "FCMierda-team-logo.png");
    const buf = fs.readFileSync(logoPath);
    cachedLogoDataUri = `data:image/png;base64,${buf.toString("base64")}`;
    return cachedLogoDataUri;
  } catch {
    return null;
  }
}

function formatDateBadge(dateStr?: string | null): string {
  if (!dateStr) return "Match Report";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDeadline(iso?: string | null): string {
  if (!iso) return "tomorrow at 12:00 PM";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "tomorrow at 12:00 PM";
  return d.toLocaleString("en-GB", {
    timeZone: "Europe/Amsterdam",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type OgMatchRow = {
  id: number;
  date: string | null;
  opponent: string;
  game_result: string | null;
  goals_fcmierda: number | string | null;
  goals_opponent: number | string | null;
  competition: string | null;
  fcmierda_man_of_the_match: string | null;
  motm_voting_enabled: boolean | null;
  motm_voting_open: boolean | null;
  motm_voting_ends_at: string | null;
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const matchId = Number(searchParams.get("matchId"));

    let match: OgMatchRow | null = null;

    if (Number.isInteger(matchId) && matchId > 0) {
      const rows = (await sql`
        SELECT
          id,
          date,
          opponent,
          game_result,
          goals_fcmierda,
          goals_opponent,
          competition,
          fcmierda_man_of_the_match,
          motm_voting_enabled,
          motm_voting_open,
          motm_voting_ends_at
        FROM match_result
        WHERE id = ${matchId}
        LIMIT 1
      `) as OgMatchRow[];
      match = rows[0] || null;
    } else {
      const rows = (await sql`
        SELECT
          id,
          date,
          opponent,
          game_result,
          goals_fcmierda,
          goals_opponent,
          competition,
          fcmierda_man_of_the_match,
          motm_voting_enabled,
          motm_voting_open,
          motm_voting_ends_at
        FROM match_result
        ORDER BY date DESC NULLS LAST, id DESC
        LIMIT 1
      `) as OgMatchRow[];
      match = rows[0] || null;
    }

    const logoDataUri = getLogoDataUri();
    const opponent = (match?.opponent || "Opponent").trim();
    const goalsFc = match?.goals_fcmierda ?? "-";
    const goalsOpp = match?.goals_opponent ?? "-";
    const rawResult = String(match?.game_result || "").trim().toLowerCase();
    const isWin = rawResult === "win" || rawResult === "won";
    const isDraw = rawResult === "draw";
    const isLoss = rawResult === "loss" || rawResult === "lost";

    const outcomeLabel = isWin
      ? "VICTORY"
      : isDraw
      ? "DRAW"
      : isLoss
      ? "DEFEAT"
      : "MATCH RESULT";
    const outcomeBg = isWin
      ? "rgba(6, 78, 59, 0.9)"
      : isDraw
      ? "rgba(120, 53, 15, 0.9)"
      : isLoss
      ? "rgba(136, 19, 55, 0.9)"
      : "rgba(31, 41, 55, 0.9)";
    const outcomeBorder = isWin
      ? "#10b981"
      : isDraw
      ? "#f59e0b"
      : isLoss
      ? "#f43f5e"
      : "#4b5563";
    const outcomeColor = isWin
      ? "#6ee7b7"
      : isDraw
      ? "#fcd34d"
      : isLoss
      ? "#fda4af"
      : "#e5e7eb";

    const votingOpen = Boolean(
      match?.motm_voting_enabled &&
        match?.motm_voting_open &&
        (!match.motm_voting_ends_at ||
          new Date(match.motm_voting_ends_at).getTime() > Date.now())
    );
    const winner = String(match?.fcmierda_man_of_the_match || "").trim();
    const competition = String(match?.competition || "Powerleague Rotterdam").trim();
    const dateLabel = formatDateBadge(match?.date);

    // Dynamically scale opponent font size so long team names never wrap awkwardly
    const opponentFontSize = opponent.length > 18 ? 42 : opponent.length > 12 ? 50 : 58;

    return new ImageResponse(
      (
        <div
          style={{
            width: "1200px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background:
              "linear-gradient(135deg, #030712 0%, #071a14 48%, #0f172a 100%)",
            color: "#ffffff",
            padding: "46px 56px",
            fontFamily: "sans-serif",
            position: "relative",
          }}
        >
          {/* Top Bar: Club Identity + Match Date & Competition */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
              {logoDataUri ? (
                <img
                  src={logoDataUri}
                  width={76}
                  height={76}
                  alt="FC Mierda"
                  style={{
                    borderRadius: "9999px",
                    border: "3px solid rgba(16, 185, 129, 0.65)",
                    objectFit: "cover",
                  }}
                />
              ) : (
                <div
                  style={{
                    width: "76px",
                    height: "76px",
                    borderRadius: "9999px",
                    background: "#064e3b",
                    border: "3px solid #10b981",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "28px",
                    fontWeight: 900,
                    color: "#6ee7b7",
                  }}
                >
                  FCM
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    fontSize: "30px",
                    fontWeight: 900,
                    letterSpacing: "0.04em",
                    color: "#ffffff",
                  }}
                >
                  FC MIERDA
                </div>
                <div
                  style={{
                    fontSize: "19px",
                    color: "#9ca3af",
                    marginTop: "2px",
                  }}
                >
                  {competition}
                </div>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div
                style={{
                  padding: "10px 22px",
                  borderRadius: "9999px",
                  background: "rgba(0, 0, 0, 0.55)",
                  border: "1px solid rgba(255, 255, 255, 0.16)",
                  fontSize: "20px",
                  fontWeight: 700,
                  color: "#e5e7eb",
                }}
              >
                {dateLabel}
              </div>
              <div
                style={{
                  padding: "10px 24px",
                  borderRadius: "9999px",
                  background: outcomeBg,
                  border: `2px solid ${outcomeBorder}`,
                  fontSize: "20px",
                  fontWeight: 900,
                  letterSpacing: "0.08em",
                  color: outcomeColor,
                }}
              >
                {outcomeLabel}
              </div>
            </div>
          </div>

          {/* Center Scoreboard Hero */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              padding: "30px 40px",
              borderRadius: "28px",
              background: "rgba(3, 7, 18, 0.78)",
              border: "2px solid rgba(16, 185, 129, 0.35)",
            }}
          >
            {/* Left Team */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                width: "38%",
              }}
            >
              <div
                style={{
                  fontSize: "18px",
                  fontWeight: 700,
                  color: "#34d399",
                  letterSpacing: "0.12em",
                  marginBottom: "6px",
                }}
              >
                HOME / SQUAD
              </div>
              <div
                style={{
                  fontSize: "54px",
                  fontWeight: 900,
                  color: "#ffffff",
                  lineHeight: 1.05,
                }}
              >
                FC Mierda
              </div>
            </div>

            {/* Score */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "24px",
                padding: "16px 34px",
                borderRadius: "22px",
                background: "rgba(0, 0, 0, 0.75)",
                border: "2px solid rgba(255, 255, 255, 0.14)",
              }}
            >
              <div
                style={{
                  fontSize: "88px",
                  fontWeight: 900,
                  color: "#34d399",
                  lineHeight: 1,
                }}
              >
                {String(goalsFc)}
              </div>
              <div
                style={{
                  fontSize: "56px",
                  fontWeight: 700,
                  color: "#6b7280",
                  lineHeight: 1,
                }}
              >
                -
              </div>
              <div
                style={{
                  fontSize: "88px",
                  fontWeight: 900,
                  color: "#fb7185",
                  lineHeight: 1,
                }}
              >
                {String(goalsOpp)}
              </div>
            </div>

            {/* Right Team */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                textAlign: "right",
                width: "38%",
              }}
            >
              <div
                style={{
                  fontSize: "18px",
                  fontWeight: 700,
                  color: "#9ca3af",
                  letterSpacing: "0.12em",
                  marginBottom: "6px",
                }}
              >
                OPPONENT
              </div>
              <div
                style={{
                  fontSize: `${opponentFontSize}px`,
                  fontWeight: 900,
                  color: "#a7f3d0",
                  lineHeight: 1.08,
                }}
              >
                {opponent}
              </div>
            </div>
          </div>

          {/* Bottom Call-To-Action Banner */}
          {votingOpen ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "22px 32px",
                borderRadius: "22px",
                background:
                  "linear-gradient(90deg, rgba(120, 53, 15, 0.92) 0%, rgba(180, 83, 9, 0.85) 100%)",
                border: "2px solid #fbbf24",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    fontSize: "30px",
                    fontWeight: 900,
                    color: "#fef3c7",
                  }}
                >
                  MAN OF THE MATCH VOTING OPEN
                </div>
                <div
                  style={{
                    fontSize: "20px",
                    color: "#fde68a",
                    marginTop: "4px",
                  }}
                >
                  Players (1x) &amp; Coaches/Supporters (1.5x) — Vote before{" "}
                  {formatDeadline(match?.motm_voting_ends_at)}
                </div>
              </div>
              <div
                style={{
                  padding: "14px 28px",
                  borderRadius: "9999px",
                  background: "#fbbf24",
                  color: "#111827",
                  fontSize: "24px",
                  fontWeight: 900,
                }}
              >
                VOTE NOW →
              </div>
            </div>
          ) : winner ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "22px 32px",
                borderRadius: "22px",
                background: "rgba(120, 53, 15, 0.45)",
                border: "2px solid rgba(251, 191, 36, 0.7)",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    fontSize: "19px",
                    fontWeight: 800,
                    color: "#fbbf24",
                    letterSpacing: "0.08em",
                  }}
                >
                  MAN OF THE MATCH
                </div>
                <div
                  style={{
                    fontSize: "38px",
                    fontWeight: 900,
                    color: "#ffffff",
                    marginTop: "2px",
                  }}
                >
                  {winner}
                </div>
              </div>
              <div
                style={{
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#d1d5db",
                }}
              >
                fcmierda.nl/results
              </div>
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "20px 30px",
                borderRadius: "20px",
                background: "rgba(17, 24, 39, 0.85)",
                border: "1px solid rgba(75, 85, 99, 0.6)",
              }}
            >
              <div
                style={{
                  fontSize: "24px",
                  fontWeight: 800,
                  color: "#e5e7eb",
                }}
              >
                View full match recap, goal scorers &amp; team stats
              </div>
              <div
                style={{
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#34d399",
                }}
              >
                fcmierda.nl/results
              </div>
            </div>
          )}
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          "Cache-Control":
            "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
        },
      }
    );
  } catch (err) {
    console.error("[GET /api/og/match] Error generating OG image:", err);
    return new Response("Failed to generate match preview image", {
      status: 500,
    });
  }
}
