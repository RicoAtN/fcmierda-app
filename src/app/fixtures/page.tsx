import { robotoSlab, montserrat } from "@/lib/fonts";
import { headers } from "next/headers";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import Image from "next/image";
import Menu from "@/components/Menu";
import Footer from "@/components/Footer";
import { sql } from "@/lib/db";
import TeamForm from "@/components/TeamForm";
import Sponsors from "@/components/Sponsors";
import SubscribeNotificationsButton from "@/components/SubscribeNotificationsButton";
import OpponentNotificationPrompt from "@/components/OpponentNotificationPrompt";
import DatabaseUnavailableNotice from "@/components/DatabaseUnavailableNotice";
import {
  getLongTermMeta,
  isAbsentStatus,
  toLongTermAttendanceValue,
} from "@/lib/long-term-status";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Fixtures & Next Match | FC Mierda",
  description: "Check FC Mierda's upcoming match details, kickoff times, location, and player availability.",
};

export const revalidate = 300;


function isTbdText(val?: string | null): boolean {
  if (!val) return true;
  const clean = val.trim().toLowerCase();
  return (
    clean === "" ||
    clean === "-" ||
    clean === "tbd" ||
    clean === "tba" ||
    clean === "unknown" ||
    clean === "to be announced" ||
    clean === "to be announced soon"
  );
}

// Helper to format date with Weekday and structured components (timezone-safe)
function formatMatchDate(dateStr: string) {
  if (isTbdText(dateStr)) {
    return {
      weekday: "Schedule Pending",
      dateFormatted: "Date to be announced",
      fullDate: "Date to be announced",
      raw: dateStr,
      isTbd: true,
    };
  }

  const clean = dateStr.trim();
  const parts = clean.split(/[-/.]/);
  let year: number, month: number, day: number;

  if (parts.length === 3) {
    if (parts[0].length === 4) {
      // YYYY-MM-DD
      year = Number(parts[0]);
      month = Number(parts[1]) - 1;
      day = Number(parts[2]);
    } else if (parts[2].length === 4) {
      // DD-MM-YYYY
      day = Number(parts[0]);
      month = Number(parts[1]) - 1;
      year = Number(parts[2]);
    } else {
      day = Number(parts[0]);
      month = Number(parts[1]) - 1;
      year = Number(parts[2]);
      if (year < 100) year += 2000;
    }
  } else {
    const d = new Date(clean);
    if (!isNaN(d.getTime())) {
      year = d.getFullYear();
      month = d.getMonth();
      day = d.getDate();
    } else {
      return {
        weekday: "Matchday",
        dateFormatted: dateStr,
        fullDate: dateStr,
        raw: dateStr,
        isTbd: false,
      };
    }
  }

  // Create local date with year, month, day at noon to avoid UTC midnight timezone shifts
  const localDate = new Date(year, month, day, 12, 0, 0);
  const weekday = localDate.toLocaleDateString("en-US", { weekday: "long" });
  const monthName = localDate.toLocaleDateString("en-US", { month: "long" });
  const dateFormatted = `${day} ${monthName} ${year}`;

  return {
    weekday,
    dateFormatted,
    fullDate: `${weekday}, ${dateFormatted}`,
    raw: dateStr,
    isTbd: false,
  };
}

// Helper to calculate gathering time (30 min before kickoff)
function getGatheringTime(kickoff: string) {
  if (isTbdText(kickoff) || !/^\d{1,2}:\d{2}$/.test(kickoff.trim())) return "TBD";
  const [h, m] = kickoff.trim().split(":").map(Number);
  let gh = h,
    gm = m - 30;
  if (gm < 0) {
    gh = h - 1;
    gm = 60 + gm;
  }
  if (gh < 0) gh = 23;
  return `${String(gh).padStart(2, "0")}:${String(gm).padStart(2, "0")}`;
}

const fetchLatestNextGameCached = unstable_cache(
  async () => {
    const rows = await sql`
      SELECT * FROM next_game ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC LIMIT 1
    `;
    return rows[0] || null;
  },
  ["fixtures-latest-next-game"],
  { revalidate: 300, tags: ["fixtures"] }
);

// Fetch the latest game from Neon Serverless with explicit error detection
async function getNextGameDirect(): Promise<{ data: any | null; isDbError: boolean }> {
  try {
    const data = await fetchLatestNextGameCached();
    return { data, isDbError: false };
  } catch (err) {
    // Opt out of static/ISR caching on DB error so the offline notice is never stuck in cache
    await headers();
    console.warn("[FixturesPage] Could not load next game from database:", err instanceof Error ? err.message : err);
    return { data: null, isDbError: true };
  }
}

const fetchCompetitionDetailsCached = unstable_cache(
  async (compKey: string) => {
    if (compKey) {
      const rows = await sql`
        SELECT competition_name, league_link, organisation
        FROM competition
        WHERE TRIM(competition_name) = TRIM(${compKey})
        LIMIT 1
      `;
      if (rows.length && rows[0].league_link) return rows[0];
    }
    const latest = await sql`
      SELECT competition_name, league_link, organisation
      FROM competition
      WHERE league_link IS NOT NULL AND TRIM(league_link) != ''
      ORDER BY competition_id DESC
      LIMIT 1
    `;
    return latest[0] || null;
  },
  ["fixtures-competition-details"],
  { revalidate: 600, tags: ["competitions", "fixtures"] }
);

// Fetch competition details for current next game
async function getCompetitionDetails(competitionName?: string) {
  try {
    return await fetchCompetitionDetailsCached((competitionName || "").trim());
  } catch {
    return null;
  }
}

// Helper to map positions to (v) verdediger, (m) middenvelder, (a) aanvaller
function getPositionCategory(position?: string | null): "gk" | "v" | "m" | "a" | null {
  if (!position) return null;
  const p = position.toLowerCase().trim();

  if (p.includes("goal") || p.includes("keep") || p.includes("doel") || p === "gk" || p === "dm") {
    return "gk";
  }

  if (
    p.includes("def") ||
    p.includes("verd") ||
    p.includes("back") ||
    p === "cb" ||
    p === "lb" ||
    p === "rb" ||
    p === "v"
  ) {
    return "v";
  }

  if (
    p.includes("mid") ||
    p.includes("midden") ||
    p === "cm" ||
    p === "cam" ||
    p === "cdm" ||
    p === "lm" ||
    p === "rm" ||
    p === "m"
  ) {
    return "m";
  }

  if (
    p.includes("forw") ||
    p.includes("att") ||
    p.includes("aanv") ||
    p.includes("strik") ||
    p.includes("spits") ||
    p.includes("wing") ||
    p === "st" ||
    p === "lw" ||
    p === "rw" ||
    p === "cf" ||
    p === "a"
  ) {
    return "a";
  }

  return null;
}

type PlayerMapItem = {
  id: number;
  name: string;
  number: string | null;
  position: string | null;
  positionCode: "gk" | "v" | "m" | "a" | null;
  longTermStatus: string | null;
};

const fetchPlayersMapCached = unstable_cache(
  async () => {
    const rows = await sql`
      SELECT player_id, player_name, player_number, player_position, long_term_status
      FROM player_statistics
      WHERE player_name IS NOT NULL
    `;
    const map: Record<string, PlayerMapItem> = {};
    for (const r of rows) {
      if (r.player_name) {
        const code = getPositionCategory(r.player_position);
        map[r.player_name.trim().toLowerCase()] = {
          id: Number(r.player_id),
          name: r.player_name.trim(),
          number: r.player_number ? String(r.player_number).replace(/^#\s*/, "") : null,
          position: r.player_position,
          positionCode: code,
          longTermStatus: r.long_term_status ? String(r.long_term_status) : null,
        };
      }
    }
    return map;
  },
  ["fixtures-players-map"],
  { revalidate: 300, tags: ["players", "fixtures"] }
);

// Fetch player metadata (number, position, id, long_term_status) from database
async function getPlayersMap(): Promise<Record<string, PlayerMapItem>> {
  try {
    return await fetchPlayersMapCached();
  } catch {
    return {};
  }
}

type HistoricMatchItem = {
  id: number;
  date: string;
  opponent: string;
  game_result?: string | null;
  goals_fcmierda?: number | string | null;
  goals_opponent?: number | string | null;
};

const fetchHistoricOpponentCached = unstable_cache(
  async (clean: string, likeExact: string, likeBase: string) => {
    const rows = await sql`
      SELECT
        id,
        date,
        opponent,
        game_result,
        goals_fcmierda,
        goals_opponent
      FROM match_result
      WHERE LOWER(TRIM(opponent)) = LOWER(${clean})
         OR opponent ILIKE ${likeExact}
         OR opponent ILIKE ${likeBase}
      ORDER BY date DESC NULLS LAST, id DESC
    `;
    return rows as HistoricMatchItem[];
  },
  ["fixtures-historic-opponent"],
  { revalidate: 600, tags: ["results", "fixtures"] }
);

async function getHistoricMatchesAgainstOpponent(opponentName?: string): Promise<HistoricMatchItem[]> {
  if (!opponentName || !opponentName.trim() || opponentName === "-") {
    return [];
  }
  const clean = opponentName.trim();
  const base = clean.replace(/\s+\d+$/, "").trim();
  const likeExact = `%${clean}%`;
  const likeBase = base.length >= 3 ? `%${base}%` : likeExact;

  try {
    return await fetchHistoricOpponentCached(clean, likeExact, likeBase);
  } catch (err) {
    console.warn("[FixturesPage] Could not load historic matches against opponent:", err);
    return [];
  }
}

function getMatchOutcome(m: HistoricMatchItem): { outcome: "W" | "D" | "L"; gf: number; ga: number } {
  const gf = Number(m.goals_fcmierda ?? 0);
  const ga = Number(m.goals_opponent ?? 0);
  const gr = (m.game_result || "").trim().toLowerCase();

  let outcome: "W" | "D" | "L";
  if (gr === "win" || gr === "won" || gr === "w") {
    outcome = "W";
  } else if (gr === "loss" || gr === "lost" || gr === "l") {
    outcome = "L";
  } else if (gr === "draw" || gr === "d" || gr === "tie") {
    outcome = "D";
  } else {
    if (gf > ga) outcome = "W";
    else if (gf < ga) outcome = "L";
    else outcome = "D";
  }

  return { outcome, gf, ga };
}

const colorFor = (r: "W" | "D" | "L") =>
  r === "W"
    ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/50 shadow-emerald-500/10"
    : r === "D"
    ? "bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-amber-500/10"
    : "bg-rose-500/20 text-rose-400 border-rose-500/50 shadow-rose-500/10";

function cleanPlayerDisplayName(rawName: string, playerInfo?: PlayerMapItem | null): string {
  const base = playerInfo?.name || rawName || "";
  return base.replace(/^\s*#?\d+[\s.-]*/, "").trim();
}

function findPlayerData(name: string, playersMap: Record<string, PlayerMapItem>): PlayerMapItem | null {
  const clean = cleanPlayerDisplayName(name).toLowerCase();
  if (playersMap[clean]) return playersMap[clean];
  for (const [key, val] of Object.entries(playersMap)) {
    const cleanKey = cleanPlayerDisplayName(key).toLowerCase();
    if (cleanKey === clean || cleanKey.includes(clean) || clean.includes(cleanKey)) {
      return val;
    }
  }
  return null;
}

const POSITION_ORDER: Record<string, number> = {
  gk: 1, // Goalkeepers
  v: 2,  // Defenders
  m: 3,  // Midfielders
  a: 4,  // Attackers
};

function sortPlayersByPosition(
  names: string[],
  playersMap: Record<string, PlayerMapItem>
): string[] {
  return [...names].sort((a, b) => {
    const pA = findPlayerData(a, playersMap);
    const pB = findPlayerData(b, playersMap);

    const orderA = (pA?.positionCode && POSITION_ORDER[pA.positionCode]) ?? 99;
    const orderB = (pB?.positionCode && POSITION_ORDER[pB.positionCode]) ?? 99;

    if (orderA !== orderB) {
      return orderA - orderB;
    }

    const nameA = cleanPlayerDisplayName(a, pA).toLowerCase();
    const nameB = cleanPlayerDisplayName(b, pB).toLowerCase();
    return nameA.localeCompare(nameB);
  });
}

export default async function FixturesPage() {
  const [nextGameRes, playersMap] = await Promise.all([
    getNextGameDirect(),
    getPlayersMap(),
  ]);

  const nextGame = nextGameRes.data;

  // 1. Explicit Database Connection / Quota Restriction state
  if (nextGameRes.isDbError) {
    return (
      <div className="relative min-h-screen flex flex-col items-center bg-gray-900 text-white">
        <Menu />
        <main className="flex-1 w-full flex flex-col items-center justify-center pt-24 sm:pt-36 pb-14 px-3.5 sm:px-6">
          <DatabaseUnavailableNotice
            title="Fixture & Availability Data Temporarily Unavailable"
            description="The next match fixture details, kickoff time, and squad availability cannot be retrieved right now because database access is offline or restricted by quota limits."
            className="my-8"
          />
        </main>
        <Sponsors />
        <Footer />
      </div>
    );
  }

  // 2. Legitimate empty database state (no upcoming fixture entered yet)
  if (!nextGame) {
    return (
      <div className="relative min-h-screen flex flex-col items-center bg-gray-900 text-white">
        <Menu />
        <main className="flex-1 flex flex-col items-center justify-center pt-24 sm:pt-36 pb-14 p-6 text-center">
          <div className="p-8 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl max-w-md">
            <div className="inline-block px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-bold uppercase tracking-wider mb-3">
              Fixture Schedule
            </div>
            <h2 className={`text-2xl font-bold mb-2 text-white ${robotoSlab.className}`}>Next Match Schedule Pending</h2>
            <p className="text-gray-300 text-xs sm:text-sm leading-relaxed mb-5">
              The match schedule for the upcoming round is currently being finalized with the league organizer.
            </p>
            <div className="flex justify-center">
              <SubscribeNotificationsButton variant="subtle" />
            </div>
          </div>
        </main>
        <Sponsors />
        <Footer />
      </div>
    );
  }

  // Defensive: fallback for missing fields
  const safeGame = {
    date: nextGame.date || "-",
    kickoff: nextGame.kickoff || "-",
    opponent: nextGame.opponent || "-",
    location: nextGame.location || "-",
    competition: nextGame.competition || "-",
    note: nextGame.note || "-",
  };

  const isOpponentTBD = isTbdText(safeGame.opponent);
  const isDateTBD = isTbdText(safeGame.date);
  const isKickoffTBD = isTbdText(safeGame.kickoff);
  const isAnyScheduleTBD = isOpponentTBD || isDateTBD || isKickoffTBD;

  const [competitionInfo, historicMatches] = await Promise.all([
    getCompetitionDetails(safeGame.competition),
    isOpponentTBD
      ? Promise.resolve([])
      : getHistoricMatchesAgainstOpponent(safeGame.opponent),
  ]);
  const leagueLink = competitionInfo?.league_link;

  const overallH2hStats = historicMatches.reduce(
    (acc, m) => {
      const { outcome } = getMatchOutcome(m);
      if (outcome === "W") acc.w++;
      else if (outcome === "D") acc.d++;
      else if (outcome === "L") acc.l++;
      return acc;
    },
    { w: 0, d: 0, l: 0 }
  );

  // Overall record in numbers: wins, draws, and losses
  const overallH2hSummary =
    historicMatches.length > 0
      ? `${overallH2hStats.w}W ${overallH2hStats.d}D ${overallH2hStats.l}L`
      : null;

  // Always show strictly the last max 5 games in the score tiles
  const last5HistoricMatches = historicMatches.slice(0, 5);

  // Attendance processing (sorted: GK -> Defenders -> Midfielders -> Attackers)
  const rawAttendance: Record<string, string> = nextGame.attendance || {};
  const attendance: Record<string, string> = { ...rawAttendance };

  // Ensure any player with an active persistent long-term status is reflected even if next_game was reset
  const existingKeysLower = new Map<string, string>();
  for (const k of Object.keys(attendance)) {
    existingKeysLower.set(cleanPlayerDisplayName(k).toLowerCase(), k);
  }
  for (const pInfo of Object.values(playersMap)) {
    const ltVal = toLongTermAttendanceValue(pInfo.longTermStatus);
    if (!ltVal) continue;
    const cleanLower = cleanPlayerDisplayName(pInfo.name).toLowerCase();
    const matchedKey = existingKeysLower.get(cleanLower);
    const cur = matchedKey ? attendance[matchedKey] : undefined;
    if (!cur || cur === "unknown" || cur === "absent" || cur.startsWith("lt:")) {
      attendance[matchedKey || cleanPlayerDisplayName(pInfo.name)] = ltVal;
    }
  }

  const present = sortPlayersByPosition(
    Object.entries(attendance)
      .filter(([_, status]) => status === "present")
      .map(([name]) => name),
    playersMap
  );
  const notSure = sortPlayersByPosition(
    Object.entries(attendance)
      .filter(([_, status]) => status === "not sure")
      .map(([name]) => name),
    playersMap
  );
  const absent = sortPlayersByPosition(
    Object.entries(attendance)
      .filter(([_, status]) => isAbsentStatus(String(status)))
      .map(([name]) => name),
    playersMap
  );
  const supporters = Object.entries(attendance)
    .filter(
      ([_, status]) => status === "supporter" || status === "coach"
    )
    .map(([name]) => name);

  const matchDate = formatMatchDate(safeGame.date);
  const gatheringTime = getGatheringTime(safeGame.kickoff);

  return (
    <div className="relative min-h-screen flex flex-col items-center w-full bg-gray-900 text-white overflow-x-hidden">
      {/* Navigation Bar */}
      <Menu />

      {/* Main Fixtures Container */}
      <main className="w-full flex flex-col items-center pt-24 sm:pt-36 pb-14 sm:pb-20 px-3.5 sm:px-6">
        {/* Hero Header */}
        <div className="max-w-3xl w-full text-center mb-6 sm:mb-10">
          <h1 className={`text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-white mb-2.5 sm:mb-3 drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] ${robotoSlab.className}`}>
            Upcoming Fixture
          </h1>

          <p className={`text-sm sm:text-base md:text-lg text-gray-200 font-medium max-w-xl mx-auto leading-relaxed px-2 ${montserrat.className}`}>
            Kickoff times, venue details, and live squad attendance for FC Mierda&apos;s next match.
          </p>
        </div>

        {/* Next Game Match Center Card */}
        <div className="max-w-4xl w-full rounded-2xl sm:rounded-3xl p-2.5 sm:p-8 md:p-10 text-white bg-gradient-to-b from-gray-950 via-gray-950/95 to-gray-900/90 border border-gray-800 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-md mx-auto mb-10">

          {/* Centered Recent Form Badge */}
          <div className="flex justify-center mb-5 pb-3 border-b border-gray-800/80">
            <TeamForm teamId={1} />
          </div>

          {/* Unified Kick-Off Tile Container */}
          <div className="p-2.5 sm:p-6 md:p-7 rounded-2xl sm:rounded-3xl bg-gradient-to-b from-gray-950 via-black/90 to-gray-950 border border-emerald-500/35 shadow-[0_0_35px_rgba(16,185,129,0.18)] w-full max-w-2xl mx-auto space-y-2.5 sm:space-y-4">

            {/* 1. Top Header: Stacked Match Date */}
            <div className="flex flex-col items-center justify-center pb-2 border-b border-gray-800/80 w-full text-center">
              <span
                className={`font-extrabold text-xs sm:text-sm tracking-wide uppercase ${
                  isDateTBD ? "text-amber-400" : "text-emerald-400"
                }`}
              >
                {matchDate.weekday}
              </span>
              <span
                className={`font-bold text-sm sm:text-base md:text-lg tracking-tight ${
                  isDateTBD ? "text-amber-200" : "text-white"
                }`}
              >
                {matchDate.dateFormatted}
              </span>
            </div>

            {/* 2. Central Row: FC Mierda (Left) | Kick-Off Time (Center) | Opponent (Right) */}
            <div className="flex items-center justify-between gap-1 sm:gap-4 md:gap-6 py-1 sm:py-2 w-full min-w-0">

              {/* Left Side: FC Mierda */}
              <div className="flex flex-col items-center text-center w-[72px] sm:w-[110px] md:w-[130px] shrink-0 min-w-0">
                <div className="relative w-12 h-12 sm:w-16 sm:h-16 md:w-20 md:h-20 mb-1 drop-shadow-[0_4px_16px_rgba(16,185,129,0.35)] shrink-0">
                  <Image
                    src="/FCMierda-team-logo.png"
                    alt="FC Mierda"
                    fill
                    className="object-contain"
                    sizes="(max-width: 640px) 48px, (max-width: 768px) 64px, 80px"
                    priority
                  />
                </div>
                <h3 className={`text-[11px] sm:text-sm md:text-base font-black text-emerald-400 tracking-tight truncate max-w-full font-mono ${robotoSlab.className}`}>
                  FC Mierda
                </h3>
              </div>

              {/* Center: Kick-Off Digital Clock & Gathering */}
              <div className="flex flex-col items-center justify-center text-center flex-1 min-w-0 px-0.5 sm:px-2">
                <div className="text-[10px] sm:text-xs md:text-sm font-bold uppercase tracking-widest text-emerald-400 mb-0.5">
                  Kick-Off
                </div>
                <div
                  className={`text-2xl sm:text-4xl md:text-5xl font-black tracking-tight font-mono drop-shadow-[0_2px_12px_rgba(255,255,255,0.2)] ${
                    isKickoffTBD ? "text-amber-300" : "text-white"
                  } ${robotoSlab.className}`}
                >
                  {isKickoffTBD ? "TBD" : safeGame.kickoff}
                </div>
                <div className="inline-flex items-center justify-center gap-1 px-2 py-0.5 sm:px-3 sm:py-1 rounded-full bg-gray-900/90 border border-gray-700/70 text-[9px] sm:text-xs md:text-sm font-medium text-gray-200 shadow-md mt-1.5 sm:mt-2.5 whitespace-nowrap shrink-0 max-w-full backdrop-blur-sm">
                  <span className="text-gray-300 whitespace-nowrap">Gathering:</span>
                  <strong
                    className={`font-mono font-bold text-[9px] sm:text-xs md:text-sm whitespace-nowrap ${
                      isKickoffTBD ? "text-amber-300" : "text-emerald-300"
                    }`}
                  >
                    {gatheringTime}
                  </strong>
                </div>

                {/* Historic Match Results or Pending Status */}
                <div className="flex flex-col items-center justify-center mt-2 sm:mt-3 pt-1.5 sm:pt-2.5 border-t border-gray-800/80 w-full max-w-[195px] sm:max-w-[280px] md:max-w-[320px]">
                  {isOpponentTBD ? (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gray-900/80 border border-gray-800 text-[10px] text-gray-400">
                      <span>Fixture draw pending</span>
                    </div>
                  ) : (
                    <>
                      {/* Header Pill with Color-Coded Overall Record (Green Win, Orange Draw, Red Loss) */}
                      <div
                        title={`Overall record vs ${safeGame.opponent}: ${overallH2hStats.w} wins, ${overallH2hStats.d} draws, ${overallH2hStats.l} losses in ${historicMatches.length} total matches`}
                        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-gray-950/95 border border-gray-800 text-[10px] sm:text-xs mb-1.5 shadow-sm"
                      >
                        <span className="text-gray-400 font-bold uppercase tracking-wider text-[9px] sm:text-[10px]">
                          ⚔️ H2H:
                        </span>
                        {historicMatches.length > 0 ? (
                          <span className="inline-flex items-center gap-1.5 font-mono font-bold text-[11px] sm:text-xs">
                            <span className="text-emerald-400 font-black">{overallH2hStats.w}W</span>
                            <span className="text-gray-600 font-light">•</span>
                            <span className="text-amber-400 font-black">{overallH2hStats.d}D</span>
                            <span className="text-gray-600 font-light">•</span>
                            <span className="text-rose-400 font-black">{overallH2hStats.l}L</span>
                          </span>
                        ) : (
                          <span className="font-normal text-[10px] text-gray-500 lowercase">0 matches</span>
                        )}
                      </div>

                      {/* Form Tiles Row (Single horizontal row with score) */}
                      {last5HistoricMatches.length > 0 ? (
                        <div className="w-full flex flex-col items-center">
                          <div className="flex items-center justify-center gap-1.5 sm:gap-2 my-0.5 flex-nowrap w-full">
                            {last5HistoricMatches.map((m, i) => {
                              const { outcome, gf, ga } = getMatchOutcome(m);
                              const isLatest = i === 0;
                              return (
                                <Link
                                  key={m.id}
                                  href={`/results#match-${m.id}`}
                                  title={`${isLatest ? "Most Recent - " : ""}${m.date ? `${m.date}: ` : ""}${outcome === "W" ? "Win" : outcome === "D" ? "Draw" : "Loss"} (${gf}-${ga}) vs ${m.opponent} (Click to view recap)`}
                                  className={`group/h2h flex flex-col items-center justify-center rounded-xl border shadow-sm ${colorFor(
                                    outcome
                                  )} font-extrabold transition-all duration-200 hover:scale-105 active:scale-95 ${
                                    isLatest ? "ring-2 ring-emerald-400/60" : ""
                                  } w-[33px] sm:w-10 md:w-11 h-[36px] sm:h-11 md:h-12 shrink-0 cursor-pointer`}
                                >
                                  <span className="text-xs sm:text-sm md:text-base leading-none">
                                    {outcome}
                                  </span>
                                  <span className="text-[7.5px] sm:text-[9.5px] md:text-[10px] font-mono font-bold tracking-tight leading-none mt-1 opacity-90 group-hover/h2h:opacity-100">
                                    {gf}-{ga}
                                  </span>
                                </Link>
                              );
                            })}
                          </div>

                          {/* Direction Legend (Identical to TeamForm) */}
                          {last5HistoricMatches.length > 1 && (
                            <div className="flex justify-between w-full px-1 text-[9px] sm:text-[10px] text-gray-400 font-semibold mt-1">
                              <span>← Most Recent</span>
                              <span>Older →</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gray-900/60 border border-gray-800 text-[10px] text-gray-400">
                          <span>First meeting</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Right Side: Opponent */}
              <div className="flex flex-col items-center text-center w-[72px] sm:w-[110px] md:w-[130px] shrink-0 min-w-0">
                {isOpponentTBD ? (
                  <>
                    <div className="w-12 h-12 sm:w-16 sm:h-16 md:w-20 md:h-20 mb-1 rounded-2xl bg-gradient-to-br from-amber-950/70 via-gray-900 to-black border-2 border-dashed border-amber-500/80 shadow-[0_0_25px_rgba(245,158,11,0.25)] flex items-center justify-center text-xl sm:text-3xl md:text-4xl shrink-0 group">
                      <span className="animate-pulse">⏳</span>
                    </div>
                    <h3 className={`text-[11px] sm:text-sm md:text-base font-black text-amber-300 tracking-tight font-mono ${robotoSlab.className}`}>
                      TBD
                    </h3>
                    <span className="mt-0.5 inline-block text-[8px] sm:text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 whitespace-nowrap">
                      To Be Announced
                    </span>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 sm:w-16 sm:h-16 md:w-20 md:h-20 mb-1 rounded-full bg-gradient-to-br from-gray-800 to-gray-950 border-2 border-gray-700 shadow-xl flex items-center justify-center text-lg sm:text-2xl md:text-3xl drop-shadow-md shrink-0">
                      ⚽
                    </div>
                    <h3 className={`text-[11px] sm:text-sm md:text-base font-black text-white tracking-tight break-words line-clamp-2 max-w-full font-mono ${robotoSlab.className}`}>
                      {safeGame.opponent}
                    </h3>
                  </>
                )}
              </div>

            </div>

            {/* Notification alert directly inside tile when opponent, date, or time is TBD */}
            {isAnyScheduleTBD && (
              <div className="pt-1 w-full">
                <OpponentNotificationPrompt isSchedulePending={isDateTBD || isKickoffTBD} />
              </div>
            )}

            {/* 3. Bottom Footer: Location, Competition & Note */}
            <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-2 pt-2 border-t border-gray-800/80 w-full">
              {safeGame.location && safeGame.location !== "-" && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(safeGame.location)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group/loc inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-xl bg-gray-900/90 hover:bg-gray-800 border border-gray-800 hover:border-emerald-500/50 text-gray-300 hover:text-white text-[10px] sm:text-xs transition-all max-w-full shadow-sm"
                  title={`Open ${safeGame.location} in Google Maps`}
                >
                  <span className="text-emerald-400 shrink-0 text-xs">📍</span>
                  <span className="font-medium truncate">{safeGame.location}</span>
                  <span className="text-[9px] text-gray-400 group-hover/loc:text-emerald-300 group-hover/loc:translate-x-0.5 transition-transform shrink-0">↗</span>
                </a>
              )}

              {safeGame.competition && safeGame.competition !== "-" && (
                <div className="text-[10px] sm:text-xs text-gray-300 px-1">
                  <span className="font-semibold text-amber-300 text-center">
                    {safeGame.competition}
                  </span>
                </div>
              )}

              {/* Match Note */}
              {safeGame.note && safeGame.note !== "-" && (
                <div className="pt-1 border-t border-gray-800/60 w-full flex items-center justify-center text-center px-2">
                  <p className={`text-[11px] sm:text-xs text-gray-300 italic max-w-md mx-auto ${montserrat.className}`}>
                    &ldquo;{safeGame.note}&rdquo;
                  </p>
                </div>
              )}
            </div>

          </div>

          {/* Player Attendance Section */}
          <div className="mt-8 pt-6 border-t border-gray-800">
            <div className="text-center mb-4 sm:mb-6">
              <h3 className={`text-xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center justify-center gap-2 ${robotoSlab.className}`}>
                <span className="text-emerald-400">👥</span>
                <span>Live Squad Availability Tracker</span>
              </h3>
            </div>

            {/* Attendance Status Columns: 3-column side-by-side on mobile & desktop */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-4 mb-6">
              {/* Present Column - HERO HIGHLIGHT */}
              <div className="relative overflow-hidden p-2 sm:p-4 md:p-5 rounded-xl sm:rounded-2xl bg-gradient-to-b from-emerald-950/80 via-emerald-950/40 to-black/70 border sm:border-2 border-emerald-400/90 shadow-[0_0_25px_rgba(16,185,129,0.2)] ring-1 ring-emerald-400/30 flex flex-col justify-between min-w-0">
                <div className="min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 mb-2 sm:mb-3 pb-1.5 sm:pb-2.5 border-b border-emerald-500/30">
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="relative flex h-2 w-2 sm:h-2.5 sm:w-2.5 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 sm:h-2.5 sm:w-2.5 bg-emerald-500"></span>
                      </span>
                      <span className="text-[10px] sm:text-xs md:text-sm font-black uppercase tracking-wider text-emerald-300 whitespace-nowrap">
                        Present
                      </span>
                    </div>

                    {/* Prominent Glow Counter Badge with explicit players label */}
                    <div className="px-1.5 py-0.5 sm:px-2.5 sm:py-1 rounded-md sm:rounded-xl bg-emerald-500/20 border border-emerald-400/80 sm:border-2 shadow-[0_0_12px_rgba(16,185,129,0.35)] flex items-center justify-center self-start sm:self-auto shrink-0">
                      <span className="text-[10px] sm:text-xs md:text-sm font-bold font-mono text-emerald-200 whitespace-nowrap">
                        {present.length} {present.length === 1 ? "player" : "players"}
                      </span>
                    </div>
                  </div>

                  {/* Present Players List */}
                  {present.length > 0 ? (
                    <div className="space-y-1 sm:space-y-1.5 min-w-0">
                      {present.map((name) => {
                        const playerInfo = findPlayerData(name, playersMap);
                        const displayName = cleanPlayerDisplayName(name, playerInfo);
                        return (
                          <div
                            key={name}
                            className="px-1.5 py-1 sm:px-2.5 sm:py-2 rounded-md sm:rounded-lg bg-black/50 border border-emerald-500/30 text-[10px] sm:text-xs md:text-sm font-semibold text-emerald-100 flex items-center min-w-0 overflow-hidden shadow-sm"
                          >
                            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
                              <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 shrink-0" />
                              {playerInfo?.id !== undefined ? (
                                <Link
                                  href={`/team?playerId=${playerInfo.id}#player-bio`}
                                  className="truncate hover:underline hover:text-emerald-300 transition-colors inline-flex items-center gap-1 min-w-0 flex-1"
                                  title={`View ${displayName}'s bio`}
                                >
                                  <span className="truncate">{displayName}</span>
                                  {playerInfo.positionCode && (
                                    <span className="text-emerald-400 font-bold text-[9px] sm:text-xs shrink-0">
                                      ({playerInfo.positionCode})
                                    </span>
                                  )}
                                </Link>
                              ) : (
                                <div className="truncate inline-flex items-center gap-1 min-w-0 flex-1">
                                  <span className="truncate">{displayName}</span>
                                  {playerInfo?.positionCode && (
                                    <span className="text-emerald-400 font-bold text-[9px] sm:text-xs shrink-0">
                                      ({playerInfo.positionCode})
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[10px] sm:text-xs text-gray-400 italic py-2 text-center">None</div>
                  )}
                </div>
              </div>

              {/* Not Sure Column */}
              <div className="p-2 sm:p-4 md:p-5 rounded-xl sm:rounded-2xl bg-amber-950/30 border border-amber-500/30 shadow-md flex flex-col justify-between min-w-0">
                <div className="min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 mb-2 sm:mb-3 pb-1.5 sm:pb-2.5 border-b border-amber-500/20">
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-amber-400 shrink-0" />
                      <span className="text-[10px] sm:text-xs md:text-sm font-bold uppercase tracking-wider text-amber-300 whitespace-nowrap">
                        Not Sure
                      </span>
                    </div>
                    <div className="px-1.5 py-0.5 sm:px-2.5 sm:py-0.5 rounded-md sm:rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center self-start sm:self-auto shrink-0">
                      <span className="text-[10px] sm:text-xs md:text-sm font-bold font-mono text-amber-300 whitespace-nowrap">
                        {notSure.length} {notSure.length === 1 ? "player" : "players"}
                      </span>
                    </div>
                  </div>

                  {notSure.length > 0 ? (
                    <div className="space-y-1 sm:space-y-1.5 min-w-0">
                      {notSure.map((name) => {
                        const playerInfo = findPlayerData(name, playersMap);
                        const displayName = cleanPlayerDisplayName(name, playerInfo);
                        return (
                          <div
                            key={name}
                            className="px-1.5 py-1 sm:px-2.5 sm:py-1.5 rounded-md sm:rounded-lg bg-black/40 border border-amber-500/20 text-[10px] sm:text-xs md:text-sm font-semibold text-amber-100 flex items-center min-w-0 overflow-hidden shadow-sm"
                          >
                            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
                              <span className="w-1.5 h-1.5 sm:w-1.5 sm:h-1.5 rounded-full bg-amber-400 shrink-0" />
                              {playerInfo?.id !== undefined ? (
                                <Link
                                  href={`/team?playerId=${playerInfo.id}#player-bio`}
                                  className="truncate hover:underline hover:text-amber-200 transition-colors inline-flex items-center gap-1 min-w-0 flex-1"
                                  title={`View ${displayName}'s bio`}
                                >
                                  <span className="truncate">{displayName}</span>
                                  {playerInfo.positionCode && (
                                    <span className="text-amber-400/90 font-bold text-[9px] sm:text-[11px] shrink-0">
                                      ({playerInfo.positionCode})
                                    </span>
                                  )}
                                </Link>
                              ) : (
                                <div className="truncate inline-flex items-center gap-1 min-w-0 flex-1">
                                  <span className="truncate">{displayName}</span>
                                  {playerInfo?.positionCode && (
                                    <span className="text-amber-400/90 font-bold text-[9px] sm:text-[11px] shrink-0">
                                      ({playerInfo.positionCode})
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[10px] sm:text-xs text-gray-400 italic py-2 text-center">None</div>
                  )}
                </div>
              </div>

              {/* Absent Column */}
              <div className="p-2 sm:p-4 md:p-5 rounded-xl sm:rounded-2xl bg-rose-950/25 border border-rose-500/25 shadow-md flex flex-col justify-between opacity-90 min-w-0">
                <div className="min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 mb-2 sm:mb-3 pb-1.5 sm:pb-2.5 border-b border-rose-500/20">
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-rose-400 shrink-0" />
                      <span className="text-[10px] sm:text-xs md:text-sm font-bold uppercase tracking-wider text-rose-300 whitespace-nowrap">
                        Absent
                      </span>
                    </div>
                    <div className="px-1.5 py-0.5 sm:px-2.5 sm:py-0.5 rounded-md sm:rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-center self-start sm:self-auto shrink-0">
                      <span className="text-[10px] sm:text-xs md:text-sm font-bold font-mono text-rose-300 whitespace-nowrap">
                        {absent.length} {absent.length === 1 ? "player" : "players"}
                      </span>
                    </div>
                  </div>

                  {absent.length > 0 ? (
                    <div className="space-y-1 sm:space-y-1.5 min-w-0">
                      {absent.map((name) => {
                        const playerInfo = findPlayerData(name, playersMap);
                        const displayName = cleanPlayerDisplayName(name, playerInfo);
                        const ltMeta = getLongTermMeta(
                          attendance[name] || playerInfo?.longTermStatus
                        );
                        return (
                          <div
                            key={name}
                            className="px-1.5 py-1 sm:px-2.5 sm:py-1.5 rounded-md sm:rounded-lg bg-black/40 border border-rose-500/20 text-[10px] sm:text-xs md:text-sm font-semibold text-rose-200/80 flex items-center justify-between gap-1 min-w-0 overflow-hidden shadow-sm"
                          >
                            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
                              <span className="w-1.5 h-1.5 sm:w-1.5 sm:h-1.5 rounded-full bg-rose-400 shrink-0" />
                              {playerInfo?.id !== undefined ? (
                                <Link
                                  href={`/team?playerId=${playerInfo.id}#player-bio`}
                                  className="truncate hover:underline hover:text-rose-100 transition-colors inline-flex items-center gap-1 min-w-0 flex-1"
                                  title={`View ${displayName}'s bio`}
                                >
                                  <span className="truncate">{displayName}</span>
                                  {playerInfo.positionCode && (
                                    <span className="text-rose-400/90 font-bold text-[9px] sm:text-[11px] shrink-0">
                                      ({playerInfo.positionCode})
                                    </span>
                                  )}
                                </Link>
                              ) : (
                                <div className="truncate inline-flex items-center gap-1 min-w-0 flex-1">
                                  <span className="truncate">{displayName}</span>
                                  {playerInfo?.positionCode && (
                                    <span className="text-rose-400/90 font-bold text-[9px] sm:text-[11px] shrink-0">
                                      ({playerInfo.positionCode})
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            {ltMeta && (
                              <span
                                className="inline-flex items-center gap-1 px-1 sm:px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-500/25 text-[9px] sm:text-[10px] font-medium text-rose-300 shrink-0 leading-none"
                                title={`Long-term absent: ${ltMeta.label}`}
                              >
                                <span>{ltMeta.emoji}</span>
                                <span className="hidden md:inline">{ltMeta.shortLabel}</span>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[10px] sm:text-xs text-gray-400 italic py-2 text-center">None</div>
                  )}
                </div>
              </div>
            </div>

            {/* Coach & Supporters Section - Compact & Subtle */}
            {supporters.length > 0 && (
              <div className="my-3 sm:my-4 p-2 sm:p-2.5 rounded-xl bg-gray-900/50 border border-blue-500/20 flex flex-col items-center justify-center text-center gap-1.5 max-w-xs sm:max-w-sm mx-auto shadow-sm backdrop-blur-sm">
                <div className="flex items-center justify-center gap-1 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-blue-300">
                  <span className="text-xs">📣</span>
                  <span>Coach &amp; Supporters ({supporters.length})</span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {supporters.map((name) => (
                    <span
                      key={name}
                      className="px-2 py-0.5 rounded-full bg-blue-950/70 border border-blue-500/25 text-blue-200 text-[10px] sm:text-xs font-medium shadow-sm"
                    >
                      {cleanPlayerDisplayName(name)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Action Call-to-Action & Notification Button */}
            <div className="flex flex-col items-center justify-center gap-3 sm:gap-4 pt-4 sm:pt-6 border-t border-gray-800/80">
              {/* Prominent Hero CTA Button */}
              <Link
                href="/cms/nextgameplayeravailability#player-availability"
                className="group relative inline-flex items-center justify-center gap-3 bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-600 hover:from-emerald-500 hover:via-emerald-400 hover:to-emerald-500 text-white font-extrabold text-base sm:text-lg px-8 sm:px-10 py-3.5 sm:py-4 rounded-full shadow-[0_0_30px_rgba(16,185,129,0.35)] hover:shadow-[0_0_45px_rgba(16,185,129,0.55)] ring-2 ring-emerald-400/40 hover:scale-[1.03] active:scale-[0.98] transition-all duration-200 w-full sm:w-auto text-center"
                prefetch={true}
              >
                <span className="text-xl">✍️</span>
                <span>Submit Your Availability</span>
                <svg
                  className="w-5 h-5 transition-transform duration-200 group-hover:translate-x-1.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                </svg>
              </Link>

              {/* Secondary Actions Row */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 w-full sm:w-auto">
                {leagueLink && (
                  <a
                    href={leagueLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gray-900/90 hover:bg-gray-800 text-gray-300 hover:text-emerald-300 border border-gray-700/80 hover:border-gray-600 text-xs sm:text-sm font-semibold transition-all hover:-translate-y-0.5 shadow-md w-full sm:w-auto text-center"
                  >
                    <span>League Table &amp; Schedule</span>
                    <span className="text-gray-400 text-xs">↗</span>
                  </a>
                )}

                <SubscribeNotificationsButton variant="subtle" className="w-full sm:w-auto text-xs sm:text-sm py-2.5" />
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Club Sponsors Section */}
      <Sponsors />

      {/* Footer */}
      <Footer />
    </div>
  );
}
