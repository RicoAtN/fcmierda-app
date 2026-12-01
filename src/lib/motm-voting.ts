import { sql } from "@/lib/db";
import { dispatchPushBroadcast } from "@/lib/push-server";
import { logCmsActivity } from "@/lib/cms-logger";

export type VoterRole = "player" | "supporter_coach";

export type DeadlinePreset =
  | "next_day_12"
  | "next_day_18"
  | "hours_2"
  | "hours_12"
  | "hours_24"
  | "hours_48"
  | "custom";

export interface MotmVoteRow {
  id: number;
  match_id: number;
  voter_name: string;
  voter_key: string;
  voter_role: VoterRole;
  voted_for: string;
  weight: number | string;
  created_at: string | Date;
}

export interface EligibleVoterStatus {
  name: string;
  key: string;
  role: VoterRole;
  weight: number;
  hasVoted: boolean;
}

export interface MotmStandingEntry {
  rank: number;
  name: string;
  points: number;
  voteCount: number;
  supporterVotes: number;
  playerVotes: number;
  priorMotmAwards: number;
  matchGoalContributions: number;
  wonTieBreaker: boolean;
}

export interface MotmMatchStatus {
  matchId: number;
  opponent: string;
  date: string;
  votingEnabled: boolean;
  votingOpen: boolean;
  votingEndsAt: string | null;
  adminOverride: boolean;
  announcedAt: string | null;
  winner: string;
  totalVotes: number;
  totalEligible: number;
  eligibleCandidates: string[];
  voters: EligibleVoterStatus[];
  topThree: MotmStandingEntry[];
  pinValid?: boolean;
  // Admin-only fields when authenticated
  isAdmin?: boolean;
  pinCode?: string;
  standings?: MotmStandingEntry[];
  voteAudit?: {
    id: number;
    voterName: string;
    voterRole: VoterRole;
    weight: number;
    votedFor: string;
    createdAt: string;
  }[];
}

export function normalizePersonKey(name: string): string {
  return String(name || "")
    .replace(/^\s*#?\d+\.?\s*/, "")
    .trim()
    .toLowerCase();
}

export function cleanDisplayName(name: string): string {
  return String(name || "")
    .replace(/^\s*#?\d+\.?\s*/, "")
    .trim();
}

export function parseJsonStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v || "").trim()).filter(Boolean);
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v || "").trim()).filter(Boolean);
        }
      } catch {
        return [];
      }
    }
  }
  return [];
}

/**
 * Convert a local wall-clock time in Europe/Amsterdam into an exact UTC Date,
 * accurately handling CET (UTC+1) and CEST (UTC+2) transitions on any server OS.
 */
function amsterdamWallClockToUtc(
  year: number,
  month1Based: number,
  day: number,
  hour: number,
  minute = 0
): Date {
  // Start with an approximate UTC guess assuming UTC+1
  const guessUtcMs = Date.UTC(year, month1Based - 1, day, hour - 1, minute, 0, 0);
  const guessDate = new Date(guessUtcMs);

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(guessDate);

  const getPart = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value || 0);

  const amsAsUtcMs = Date.UTC(
    getPart("year"),
    getPart("month") - 1,
    getPart("day"),
    getPart("hour") === 24 ? 0 : getPart("hour"),
    getPart("minute"),
    0,
    0
  );

  const desiredAsUtcMs = Date.UTC(year, month1Based - 1, day, hour, minute, 0, 0);
  const diffMs = desiredAsUtcMs - amsAsUtcMs;
  return new Date(guessUtcMs + diffMs);
}

/**
 * Compute voting deadline timestamp from preset or custom input.
 * Default: Next day at 12:00 PM (noon) in Europe/Amsterdam.
 */
export function computeMotmVotingDeadline(
  preset: DeadlinePreset | string = "next_day_12",
  customIso?: string | null,
  fromDate: Date = new Date()
): Date {
  if (preset === "custom" && customIso) {
    // If datetime-local string like "2026-12-02T14:00" without timezone offset, interpret as Europe/Amsterdam
    const localMatch = String(customIso)
      .trim()
      .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
    if (localMatch) {
      return amsterdamWallClockToUtc(
        Number(localMatch[1]),
        Number(localMatch[2]),
        Number(localMatch[3]),
        Number(localMatch[4]),
        Number(localMatch[5])
      );
    }
    const parsed = new Date(customIso);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  if (preset === "hours_2") {
    return new Date(fromDate.getTime() + 2 * 60 * 60 * 1000);
  }
  if (preset === "hours_12") {
    return new Date(fromDate.getTime() + 12 * 60 * 60 * 1000);
  }
  if (preset === "hours_24") {
    return new Date(fromDate.getTime() + 24 * 60 * 60 * 1000);
  }
  if (preset === "hours_48") {
    return new Date(fromDate.getTime() + 48 * 60 * 60 * 1000);
  }

  // Get current date parts in Europe/Amsterdam and add 1 calendar day
  const amsParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(fromDate);

  const curYear = Number(amsParts.find((p) => p.type === "year")?.value || fromDate.getUTCFullYear());
  const curMonth = Number(amsParts.find((p) => p.type === "month")?.value || fromDate.getUTCMonth() + 1);
  const curDay = Number(amsParts.find((p) => p.type === "day")?.value || fromDate.getUTCDate());

  const nextDayUtc = new Date(Date.UTC(curYear, curMonth - 1, curDay + 1));
  const targetHour = preset === "next_day_18" ? 18 : 12;

  return amsterdamWallClockToUtc(
    nextDayUtc.getUTCFullYear(),
    nextDayUtc.getUTCMonth() + 1,
    nextDayUtc.getUTCDate(),
    targetHour,
    0
  );
}

/**
 * Retrieve persistent 4-digit team MOTM PIN code from motm_settings.
 */
export async function getMotmSettings(): Promise<{
  pinCode: string;
  defaultDeadlineMode: string;
}> {
  const rows = (await sql`
    SELECT pin_code, default_deadline_mode
    FROM motm_settings
    WHERE id = 1
    LIMIT 1
  `) as { pin_code: string; default_deadline_mode: string }[];

  if (rows.length > 0 && rows[0].pin_code) {
    return {
      pinCode: String(rows[0].pin_code).trim(),
      defaultDeadlineMode: rows[0].default_deadline_mode || "next_day_12",
    };
  }

  // Ensure default row exists if missing
  await sql`
    INSERT INTO motm_settings (id, pin_code, default_deadline_mode)
    VALUES (1, '2017', 'next_day_12')
    ON CONFLICT (id) DO NOTHING
  `;
  return { pinCode: "2017", defaultDeadlineMode: "next_day_12" };
}

/**
 * Update persistent 4-digit PIN code in motm_settings.
 */
export async function updateMotmPinCode(
  newPin: string,
  updatedBy?: string,
  req?: Request | any
): Promise<string> {
  const cleanPin = String(newPin || "").trim();
  if (!/^\d{4}$/.test(cleanPin)) {
    throw new Error("PIN code must be exactly 4 digits (e.g. 2017).");
  }

  await sql`
    INSERT INTO motm_settings (id, pin_code, updated_by, updated_at)
    VALUES (1, ${cleanPin}, ${updatedBy || "Admin"}, NOW())
    ON CONFLICT (id) DO UPDATE SET
      pin_code = EXCLUDED.pin_code,
      updated_by = EXCLUDED.updated_by,
      updated_at = NOW()
  `;

  await logCmsActivity({
    action_type: "UPDATE",
    module: "motm_voting",
    entity_id: 1,
    entity_title: "Updated Man of the Match 4-digit PIN code",
    details: { updated: true },
    admin_username: updatedBy,
    req,
  });

  return cleanPin;
}

/**
 * Build deduplicated list of eligible voters for a match:
 * - Players in attendance: weight 1.0
 * - Supporters & Coach in support_coach: weight 1.5
 */
export function buildEligibleLists(
  attendanceRaw: unknown,
  supportCoachRaw: unknown,
  votes: MotmVoteRow[]
): {
  eligibleCandidates: string[];
  voters: EligibleVoterStatus[];
} {
  const attendance = parseJsonStringArray(attendanceRaw);
  const supportCoach = parseJsonStringArray(supportCoachRaw);
  const votedKeys = new Set(votes.map((v) => normalizePersonKey(v.voter_key || v.voter_name)));

  const seenCandidates = new Set<string>();
  const eligibleCandidates: string[] = [];

  const votersMap = new Map<string, EligibleVoterStatus>();

  for (const rawName of attendance) {
    const display = cleanDisplayName(rawName);
    const key = normalizePersonKey(display);
    if (!key || seenCandidates.has(key)) continue;
    seenCandidates.add(key);
    eligibleCandidates.push(display);

    votersMap.set(key, {
      name: display,
      key,
      role: "player",
      weight: 1.0,
      hasVoted: votedKeys.has(key),
    });
  }

  for (const rawSupporter of supportCoach) {
    const display = cleanDisplayName(rawSupporter);
    const key = normalizePersonKey(display);
    if (!key) continue;
    // If someone is only present as coach/supporter (not playing), their vote counts 1.5x
    if (!votersMap.has(key)) {
      votersMap.set(key, {
        name: display,
        key,
        role: "supporter_coach",
        weight: 1.5,
        hasVoted: votedKeys.has(key),
      });
    }
  }

  return {
    eligibleCandidates,
    voters: Array.from(votersMap.values()),
  };
}

function countMatchGoalContributions(goalScorersRaw: unknown): Map<string, number> {
  const map = new Map<string, number>();
  let list: any[] = [];
  if (Array.isArray(goalScorersRaw)) {
    list = goalScorersRaw;
  } else if (typeof goalScorersRaw === "string" && goalScorersRaw.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(goalScorersRaw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }

  for (const g of list) {
    const scorerKey = normalizePersonKey(g?.scorer || "");
    const assistKey = normalizePersonKey(g?.assist || "");
    if (scorerKey) map.set(scorerKey, (map.get(scorerKey) || 0) + 1);
    if (assistKey) map.set(assistKey, (map.get(assistKey) || 0) + 1);
  }
  return map;
}

/**
 * Fetch pre-match career MOTM award counts excluding the target matchId,
 * ensuring tie-breakers are 100% deterministic both before and after winner assignment.
 */
async function getPriorMotmAwardsMap(excludeMatchId: number): Promise<{
  priorAwardsByKey: Map<string, number>;
  canonicalNameByKey: Map<string, string>;
}> {
  const [playerRows, awardRows] = await Promise.all([
    sql`
      SELECT player_name
      FROM player_statistics
      WHERE player_name IS NOT NULL
    ` as Promise<{ player_name: string }[]>,
    sql`
      SELECT fcmierda_man_of_the_match AS name, COUNT(*)::int AS cnt
      FROM match_result
      WHERE id != ${excludeMatchId}
        AND fcmierda_man_of_the_match IS NOT NULL
        AND TRIM(fcmierda_man_of_the_match) != ''
      GROUP BY fcmierda_man_of_the_match
    ` as Promise<{ name: string; cnt: number }[]>,
  ]);

  const canonicalNameByKey = new Map<string, string>();
  for (const r of playerRows) {
    const raw = String(r.player_name || "").trim();
    const key = normalizePersonKey(raw);
    if (key) canonicalNameByKey.set(key, raw);
  }

  const priorAwardsByKey = new Map<string, number>();
  for (const a of awardRows) {
    const key = normalizePersonKey(a.name);
    if (key) {
      priorAwardsByKey.set(key, (priorAwardsByKey.get(key) || 0) + Number(a.cnt || 0));
    }
  }

  return { priorAwardsByKey, canonicalNameByKey };
}

/**
 * Calculate weighted MOTM standings and apply tie-breaker rules:
 * 1. Highest weighted points (player = 1.0, coach/supporter = 1.5)
 * 2. Fewest prior Man of the Match career awards (fair distribution!)
 * 3. Highest goals + assists in this match
 * 4. Earliest first vote received
 */
export function computeStandings(
  candidates: string[],
  votes: MotmVoteRow[],
  priorAwardsByKey: Map<string, number>,
  goalContribByKey: Map<string, number>
): MotmStandingEntry[] {
  const candidateDisplayByKey = new Map<string, string>();
  for (const c of candidates) {
    candidateDisplayByKey.set(normalizePersonKey(c), cleanDisplayName(c));
  }

  const agg = new Map<
    string,
    {
      name: string;
      points: number;
      voteCount: number;
      supporterVotes: number;
      playerVotes: number;
      firstVoteMs: number;
    }
  >();

  for (const v of votes) {
    const key = normalizePersonKey(v.voted_for);
    if (!key) continue;
    const display = candidateDisplayByKey.get(key) || cleanDisplayName(v.voted_for);
    const w = Number(v.weight) || (v.voter_role === "supporter_coach" ? 1.5 : 1.0);
    const createdMs = v.created_at ? new Date(v.created_at).getTime() : Number.MAX_SAFE_INTEGER;

    const cur = agg.get(key) || {
      name: display,
      points: 0,
      voteCount: 0,
      supporterVotes: 0,
      playerVotes: 0,
      firstVoteMs: createdMs,
    };

    cur.points = Math.round((cur.points + w) * 10) / 10;
    cur.voteCount += 1;
    if (v.voter_role === "supporter_coach" || w > 1.01) {
      cur.supporterVotes += 1;
    } else {
      cur.playerVotes += 1;
    }
    if (createdMs < cur.firstVoteMs) {
      cur.firstVoteMs = createdMs;
    }
    agg.set(key, cur);
  }

  const sorted = Array.from(agg.entries()).sort(([keyA, a], [keyB, b]) => {
    if (b.points !== a.points) return b.points - a.points;
    const awardsA = priorAwardsByKey.get(keyA) ?? 0;
    const awardsB = priorAwardsByKey.get(keyB) ?? 0;
    if (awardsA !== awardsB) return awardsA - awardsB; // Fewest career awards wins!
    const contribA = goalContribByKey.get(keyA) ?? 0;
    const contribB = goalContribByKey.get(keyB) ?? 0;
    if (contribB !== contribA) return contribB - contribA;
    if (a.firstVoteMs !== b.firstVoteMs) return a.firstVoteMs - b.firstVoteMs;
    return a.name.localeCompare(b.name);
  });

  return sorted.map(([key, item], index) => {
    const tiedOnPointsWithSecond =
      index === 0 && sorted.length > 1 && sorted[1][1].points === item.points;
    return {
      rank: index + 1,
      name: item.name,
      points: item.points,
      voteCount: item.voteCount,
      supporterVotes: item.supporterVotes,
      playerVotes: item.playerVotes,
      priorMotmAwards: priorAwardsByKey.get(key) ?? 0,
      matchGoalContributions: goalContribByKey.get(key) ?? 0,
      wonTieBreaker: tiedOnPointsWithSecond,
    };
  });
}

export function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(1);
}

/**
 * Atomically close voting for a match, assign the winning Man of the Match
 * (unless admin override is active), revalidate Next.js caches, and send push announcement.
 */
export async function finalizeMatchMotmVoting(
  matchId: number,
  reason: "all_voted" | "deadline" | "admin_close"
): Promise<{ finalized: boolean; winner: string }> {
  const matchRows = (await sql`
    SELECT
      id,
      date,
      opponent,
      attendance,
      support_coach,
      goal_scorers,
      fcmierda_man_of_the_match,
      motm_voting_enabled,
      motm_voting_open,
      motm_admin_override,
      motm_announced_at
    FROM match_result
    WHERE id = ${matchId}
    LIMIT 1
  `) as any[];

  if (matchRows.length === 0) {
    return { finalized: false, winner: "" };
  }

  const match = matchRows[0];
  if (!match.motm_voting_open) {
    return { finalized: false, winner: match.fcmierda_man_of_the_match || "" };
  }

  const votes = (await sql`
    SELECT id, match_id, voter_name, voter_key, voter_role, voted_for, weight, created_at
    FROM motm_votes
    WHERE match_id = ${matchId}
    ORDER BY created_at ASC, id ASC
  `) as MotmVoteRow[];

  const { eligibleCandidates } = buildEligibleLists(match.attendance, match.support_coach, votes);
  const { priorAwardsByKey, canonicalNameByKey } = await getPriorMotmAwardsMap(matchId);
  const goalContribByKey = countMatchGoalContributions(match.goal_scorers);

  const standings = computeStandings(
    eligibleCandidates,
    votes,
    priorAwardsByKey,
    goalContribByKey
  );

  const topEntry = standings[0] || null;
  const computedWinnerRaw = topEntry ? topEntry.name : "";
  const computedWinnerCanonical = computedWinnerRaw
    ? canonicalNameByKey.get(normalizePersonKey(computedWinnerRaw)) || computedWinnerRaw
    : "";

  const finalMotm = match.motm_admin_override
    ? String(match.fcmierda_man_of_the_match || "")
    : computedWinnerCanonical || String(match.fcmierda_man_of_the_match || "");

  // Atomic transition from motm_voting_open = TRUE -> FALSE prevents duplicate push notifications
  const updated = (await sql`
    UPDATE match_result
    SET
      motm_voting_open = FALSE,
      motm_announced_at = COALESCE(motm_announced_at, NOW()),
      fcmierda_man_of_the_match = ${finalMotm}
    WHERE id = ${matchId} AND motm_voting_open = TRUE
    RETURNING id, motm_announced_at
  `) as { id: number }[];

  if (updated.length === 0) {
    return { finalized: false, winner: finalMotm };
  }

  try {
    const { revalidatePath, revalidateTag } = await import("next/cache");
    revalidateTag("results", "max");
    revalidateTag("players", "max");
    revalidatePath("/results");
    revalidatePath("/team");
    revalidatePath("/statistics");
    revalidatePath("/");
  } catch {
    // ignore outside request context
  }

  await logCmsActivity({
    action_type: "UPDATE",
    module: "motm_voting",
    entity_id: matchId,
    entity_title: `Man of the Match voting closed vs ${match.opponent || "Opponent"}`,
    admin_username: reason === "admin_close" ? undefined : "System",
    details: {
      reason,
      winner: finalMotm || "No votes cast",
      total_votes: votes.length,
      top_three: standings.slice(0, 3).map((s) => ({
        rank: s.rank,
        name: s.name,
        points: s.points,
        votes: s.voteCount,
      })),
    },
  });

  // Send automatic push notification if a winner was chosen via team votes and not previously overridden
  if (finalMotm && !match.motm_admin_override && topEntry) {
    const ptsText = formatPoints(topEntry.points);
    const reasonPrefix =
      reason === "all_voted"
        ? "Everyone has voted!"
        : "Voting has closed!";
    const tieSuffix = topEntry.wonTieBreaker
      ? " (decided by fewest prior MOTM awards)"
      : "";

    try {
      await dispatchPushBroadcast({
        title: `⭐ Man of the Match: ${finalMotm}!`,
        body: `${reasonPrefix} ${finalMotm} wins Man of the Match vs ${
          match.opponent || "our opponent"
        } with ${ptsText} pts${tieSuffix}. Check out the Top 3!`,
        url: `/results#match-${matchId}`,
        topic: `fcmierda-motm-${matchId}`,
        adminUsername: "System",
      });
    } catch (pushErr) {
      console.error("[motm-voting] Failed to send MOTM winner push broadcast:", pushErr);
    }
  }

  return { finalized: true, winner: finalMotm };
}

/**
 * Check for any open MOTM voting sessions whose deadline has passed and finalize them.
 */
export async function finalizeExpiredMotmVotesIfNeeded(): Promise<number[]> {
  const dueRows = (await sql`
    SELECT id
    FROM match_result
    WHERE motm_voting_open = TRUE
      AND motm_voting_ends_at IS NOT NULL
      AND motm_voting_ends_at <= NOW()
    ORDER BY id ASC
    LIMIT 10
  `) as { id: number }[];

  const finalizedIds: number[] = [];
  for (const row of dueRows) {
    const res = await finalizeMatchMotmVoting(row.id, "deadline");
    if (res.finalized) {
      finalizedIds.push(row.id);
    }
  }
  return finalizedIds;
}

/**
 * Load full MOTM status for a given matchId (public + optional admin audit details).
 */
export async function getMatchMotmStatus(
  matchId: number,
  options?: { isAdmin?: boolean; candidatePin?: string | null }
): Promise<MotmMatchStatus | null> {
  const fetchMatchRow = async () =>
    (await sql`
      SELECT
        id,
        date,
        opponent,
        attendance,
        support_coach,
        goal_scorers,
        fcmierda_man_of_the_match,
        motm_voting_enabled,
        motm_voting_open,
        motm_voting_ends_at,
        motm_admin_override,
        motm_announced_at
      FROM match_result
      WHERE id = ${matchId}
      LIMIT 1
    `) as any[];

  let matchRows = await fetchMatchRow();
  if (matchRows.length === 0) return null;
  let match = matchRows[0];

  // Only finalize if THIS match is still open and past its deadline (0 extra queries otherwise!)
  if (
    match.motm_voting_open &&
    match.motm_voting_ends_at &&
    new Date(match.motm_voting_ends_at).getTime() <= Date.now()
  ) {
    await finalizeMatchMotmVoting(matchId, "deadline").catch((err) => {
      console.warn("[motm-voting] Lazy expire check skipped:", err);
    });
    matchRows = await fetchMatchRow();
    if (matchRows.length === 0) return null;
    match = matchRows[0];
  }

  const isVotingOpen = Boolean(match.motm_voting_open);
  const needsPinLookup = Boolean(
    options?.isAdmin ||
      (options?.candidatePin !== undefined &&
        options?.candidatePin !== null &&
        options.candidatePin !== "")
  );

  // Fetch votes (always needed) + settings only when verifying PIN or admin
  const [votes, settings] = await Promise.all([
    sql`
      SELECT id, match_id, voter_name, voter_key, voter_role, voted_for, weight, created_at
      FROM motm_votes
      WHERE match_id = ${matchId}
      ORDER BY created_at ASC, id ASC
    ` as Promise<MotmVoteRow[]>,
    needsPinLookup ? getMotmSettings() : Promise.resolve(null),
  ]);

  const { eligibleCandidates, voters } = buildEligibleLists(
    match.attendance,
    match.support_coach,
    votes
  );

  // Only query prior career MOTM awards when standings are actually needed (closed match or admin view with >=1 vote)
  const needsStandings = votes.length > 0 && (!isVotingOpen || Boolean(options?.isAdmin));
  let standings: MotmStandingEntry[] = [];
  if (needsStandings) {
    const { priorAwardsByKey } = await getPriorMotmAwardsMap(matchId);
    const goalContribByKey = countMatchGoalContributions(match.goal_scorers);
    standings = computeStandings(
      eligibleCandidates,
      votes,
      priorAwardsByKey,
      goalContribByKey
    );
  }

  const castEligibleCount = voters.filter((v) => v.hasVoted).length;
  const totalVotes = Math.max(votes.length, castEligibleCount);

  const response: MotmMatchStatus = {
    matchId: Number(match.id),
    opponent: match.opponent || "",
    date: match.date || "",
    votingEnabled: Boolean(match.motm_voting_enabled),
    votingOpen: isVotingOpen,
    votingEndsAt: match.motm_voting_ends_at
      ? new Date(match.motm_voting_ends_at).toISOString()
      : null,
    adminOverride: Boolean(match.motm_admin_override),
    announcedAt: match.motm_announced_at
      ? new Date(match.motm_announced_at).toISOString()
      : null,
    winner: String(match.fcmierda_man_of_the_match || "").trim(),
    totalVotes,
    totalEligible: voters.length,
    eligibleCandidates,
    voters,
    // Show Top 3 podium publicly once voting is closed (keeps suspense while open!)
    topThree: !isVotingOpen ? standings.slice(0, 3) : [],
  };

  if (
    settings &&
    options?.candidatePin !== undefined &&
    options?.candidatePin !== null &&
    options.candidatePin !== ""
  ) {
    response.pinValid = String(options.candidatePin).trim() === settings.pinCode;
  }

  if (options?.isAdmin) {
    response.isAdmin = true;
    response.pinCode = settings?.pinCode || "2017";
    response.standings = standings;
    response.topThree = standings.slice(0, 3);
    response.voteAudit = votes.map((v) => ({
      id: Number(v.id),
      voterName: v.voter_name,
      voterRole: v.voter_role,
      weight: Number(v.weight) || (v.voter_role === "supporter_coach" ? 1.5 : 1.0),
      votedFor: v.voted_for,
      createdAt: v.created_at ? new Date(v.created_at).toISOString() : "",
    }));
  }

  return response;
}
