import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import {
  buildEligibleLists,
  cleanDisplayName,
  finalizeExpiredMotmVotesIfNeeded,
  finalizeMatchMotmVoting,
  getMatchMotmStatus,
  getMotmSettings,
  MotmVoteRow,
  normalizePersonKey,
} from "@/lib/motm-voting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const matchId = Number(body?.matchId);
    const pin = String(body?.pin || "").trim();
    const voterNameInput = cleanDisplayName(String(body?.voterName || ""));
    const candidateNameInput = cleanDisplayName(String(body?.candidateName || ""));

    if (!Number.isInteger(matchId) || matchId <= 0) {
      return NextResponse.json({ error: "Invalid match." }, { status: 400 });
    }

    if (!/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { error: "Please enter the 4-digit PIN code.", invalidPin: true },
        { status: 400 }
      );
    }

    if (!voterNameInput || !candidateNameInput) {
      return NextResponse.json(
        { error: "Please select who you are and who you are voting for." },
        { status: 400 }
      );
    }

    if (voterNameInput.length > 60) {
      return NextResponse.json(
        { error: "Voter name is too long (max 60 characters)." },
        { status: 400 }
      );
    }

    const settings = await getMotmSettings();
    if (pin !== settings.pinCode) {
      return NextResponse.json(
        {
          error:
            "Incorrect PIN code. Ask one of the team admins (Jordy, Alon, Victor, or Rico) for the code.",
          invalidPin: true,
        },
        { status: 403 }
      );
    }

    // Close any expired voting sessions first
    await finalizeExpiredMotmVotesIfNeeded();

    const matchRows = (await sql`
      SELECT
        id,
        opponent,
        attendance,
        support_coach,
        motm_voting_enabled,
        motm_voting_open,
        motm_voting_ends_at
      FROM match_result
      WHERE id = ${matchId}
      LIMIT 1
    `) as any[];

    if (matchRows.length === 0) {
      return NextResponse.json({ error: "Match not found." }, { status: 404 });
    }

    const match = matchRows[0];

    if (!match.motm_voting_enabled || !match.motm_voting_open) {
      const latestStatus = await getMatchMotmStatus(matchId, {
        isAdmin: req.cookies.get("admin_session")?.value === "authenticated",
      });
      return NextResponse.json(
        {
          error: "Voting for this match is closed.",
          votingClosed: true,
          status: latestStatus,
        },
        { status: 400 }
      );
    }

    if (match.motm_voting_ends_at && new Date(match.motm_voting_ends_at).getTime() <= Date.now()) {
      await finalizeMatchMotmVoting(matchId, "deadline");
      const latestStatus = await getMatchMotmStatus(matchId, {
        isAdmin: req.cookies.get("admin_session")?.value === "authenticated",
      });
      return NextResponse.json(
        {
          error: "The voting deadline has just passed. The winner has been announced!",
          votingClosed: true,
          status: latestStatus,
        },
        { status: 400 }
      );
    }

    const existingVotes = (await sql`
      SELECT id, match_id, voter_name, voter_key, voter_role, voted_for, weight, created_at
      FROM motm_votes
      WHERE match_id = ${matchId}
    `) as MotmVoteRow[];

    const { eligibleCandidates, voters } = buildEligibleLists(
      match.attendance,
      match.support_coach,
      existingVotes
    );

    const voterKey = normalizePersonKey(voterNameInput);
    const candidateKey = normalizePersonKey(candidateNameInput);

    const canonicalCandidate = eligibleCandidates.find(
      (c) => normalizePersonKey(c) === candidateKey
    );
    if (!canonicalCandidate) {
      return NextResponse.json(
        { error: "You can only vote for a player who attended this match." },
        { status: 400 }
      );
    }

    if (voterKey === candidateKey) {
      return NextResponse.json(
        { error: "You cannot vote for yourself! Please choose a teammate." },
        { status: 400 }
      );
    }

    const voterEntry = voters.find((v) => v.key === voterKey);
    if (!voterEntry) {
      return NextResponse.json(
        {
          error:
            "Only players, coaches, and supporters who attended this match are eligible to vote.",
        },
        { status: 403 }
      );
    }

    const isUpdate = voterEntry.hasVoted;

    // UPSERT: allow voters to freely update/change their vote while voting is open
    // (also makes it effortless to override if a teammate jokingly voted under someone else's name)
    await sql`
      INSERT INTO motm_votes (
        match_id,
        voter_name,
        voter_key,
        voter_role,
        voted_for,
        weight
      )
      VALUES (
        ${matchId},
        ${voterEntry.name},
        ${voterEntry.key},
        ${voterEntry.role},
        ${canonicalCandidate},
        ${voterEntry.weight}
      )
      ON CONFLICT (match_id, voter_key) DO UPDATE SET
        voter_name = EXCLUDED.voter_name,
        voter_role = EXCLUDED.voter_role,
        voted_for = EXCLUDED.voted_for,
        weight = EXCLUDED.weight,
        created_at = NOW()
    `;

    // Check if every eligible voter who CAN vote has now voted
    const maxPossibleVoters =
      eligibleCandidates.length >= 2
        ? voters.length
        : voters.filter((v) => v.role === "supporter_coach").length;

    const allVotesAfter = (await sql`
      SELECT DISTINCT voter_key FROM motm_votes WHERE match_id = ${matchId}
    `) as { voter_key: string }[];

    const eligibleKeySet = new Set(voters.map((v) => v.key));
    const castEligibleCount = allVotesAfter.filter((r) =>
      eligibleKeySet.has(normalizePersonKey(r.voter_key))
    ).length;

    let autoFinalized = false;
    let announcedWinner = "";

    if (maxPossibleVoters > 0 && castEligibleCount >= maxPossibleVoters) {
      const fin = await finalizeMatchMotmVoting(matchId, "all_voted");
      autoFinalized = fin.finalized;
      announcedWinner = fin.winner;
    } else {
      try {
        const { revalidatePath, revalidateTag } = await import("next/cache");
        revalidateTag("results", "max");
        revalidatePath("/results");
      } catch {
        // ignore
      }
    }

    const isAdmin = req.cookies.get("admin_session")?.value === "authenticated";
    const updatedStatus = await getMatchMotmStatus(matchId, {
      isAdmin,
      candidatePin: pin,
    });

    return NextResponse.json({
      success: true,
      isUpdate,
      autoFinalized,
      winner: announcedWinner || updatedStatus?.winner || "",
      voterRole: voterEntry.role,
      weight: voterEntry.weight,
      status: updatedStatus,
    });
  } catch (err) {
    console.error("[POST /api/motm/vote] Error:", err);
    return NextResponse.json(
      { error: "Something went wrong saving your vote. Please try again." },
      { status: 500 }
    );
  }
}
