"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { MotmMatchStatus } from "@/lib/motm-voting";

function formatPts(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function formatDateTimeEn(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    timeZone: "Europe/Amsterdam",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", {
    timeZone: "Europe/Amsterdam",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CmsMotmAuditPanel({
  matchId,
  refreshKey,
  onMatchUpdated,
}: {
  matchId: number;
  refreshKey?: string;
  onMatchUpdated?: () => void;
}) {
  const [data, setData] = useState<MotmMatchStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>("");

  const lastFetchTimeRef = React.useRef<number>(0);

  const fetchStatus = useCallback(
    async (silent = false) => {
      if (!matchId) return;
      lastFetchTimeRef.current = Date.now();
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/motm?matchId=${matchId}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const json: MotmMatchStatus = await res.json();
          setData(json);
        }
      } catch (err) {
        console.warn("[CmsMotmAuditPanel] Could not load MOTM status:", err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [matchId]
  );

  useEffect(() => {
    setFeedback("");
    fetchStatus(false);
  }, [fetchStatus, refreshKey]);

  // Free-tier friendly: NO background interval polling!
  // Only auto-refresh when admin returns to this tab (throttled to >= 30s) while voting is open.
  useEffect(() => {
    if (!data?.votingOpen) return;
    const onVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchTimeRef.current >= 30_000
      ) {
        fetchStatus(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [data?.votingOpen, fetchStatus]);

  const handleAdminAction = async (action: "close_now" | "reopen") => {
    setActionBusy(true);
    setFeedback("");
    try {
      const res = await fetch("/api/motm/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          matchId,
          preset: "next_day_12",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback(json.error || "Action failed.");
      } else {
        if (json.status) setData(json.status);
        setFeedback(
          action === "close_now"
            ? `Voting closed! ${json.winner ? `Winner: ${json.winner}` : ""}`
            : "Voting reopened (deadline: next day at 12:00 PM)."
        );
        onMatchUpdated?.();
      }
    } catch {
      setFeedback("Network error while performing action.");
    } finally {
      setActionBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="p-3.5 rounded-xl bg-black/40 border border-gray-800 text-xs text-gray-400 flex items-center gap-2">
        <span className="w-3.5 h-3.5 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
        <span>Loading Man of the Match voting data...</span>
      </div>
    );
  }

  if (!data) return null;

  const votes = data.voteAudit || [];
  const standings = data.standings || data.topThree || [];
  const pendingVoters = (data.voters || []).filter((v) => !v.hasVoted);

  if (!data.votingEnabled && votes.length === 0) {
    return (
      <div className="p-3 rounded-xl bg-black/40 border border-gray-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-gray-400">
          🗳️ No team voting session recorded for this match.
        </span>
        <button
          type="button"
          disabled={actionBusy}
          onClick={() => handleAdminAction("reopen")}
          className="px-2.5 py-1 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 border border-amber-500/40 text-amber-300 font-semibold text-[11px] transition-colors cursor-pointer disabled:opacity-50"
        >
          🔓 Open Voting Session
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-gradient-to-b from-amber-950/20 to-black/60 border border-amber-500/30 space-y-3.5">
      {/* Top Status & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-gray-800/80">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs sm:text-sm font-bold text-amber-300 flex items-center gap-1.5">
            <span>🗳️</span>
            <span>MotM Team Voting</span>
          </span>
          {data.votingOpen ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Open
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-800 border border-gray-700 text-gray-200 text-[10px] font-bold uppercase tracking-wider">
              🏁 Finalized
            </span>
          )}
          {data.adminOverride && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-950/80 border border-purple-500/40 text-purple-200 text-[10px] font-bold uppercase tracking-wider">
              👑 Admin Override
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fetchStatus(false)}
            className="px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 text-[11px] font-semibold transition-colors cursor-pointer"
            title="Refresh voting results"
          >
            🔄 Refresh
          </button>
          {data.votingOpen ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => handleAdminAction("close_now")}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              ⏹️ Close &amp; Assign
            </button>
          ) : (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => handleAdminAction("reopen")}
              className="px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 border border-amber-500/40 text-amber-300 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              🔓 Reopen
            </button>
          )}
        </div>
      </div>

      {/* Progress & Deadline Meta */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <div className="p-2.5 rounded-lg bg-black/50 border border-gray-800 flex items-center justify-between">
          <span className="text-gray-400">Voter turnout:</span>
          <span className="font-bold text-white font-mono">
            {data.totalVotes} / {data.totalEligible} voted
          </span>
        </div>
        <div className="p-2.5 rounded-lg bg-black/50 border border-gray-800 flex items-center justify-between gap-2">
          <span className="text-gray-400">
            {data.votingOpen ? "Deadline:" : "Announced:"}
          </span>
          <span className="font-semibold text-gray-200 text-right">
            {formatDateTimeEn(data.votingOpen ? data.votingEndsAt : data.announcedAt || data.votingEndsAt)}
          </span>
        </div>
      </div>

      {/* Standings / Top 3 */}
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300/90 mb-1.5">
          {data.votingOpen ? "📊 Live Standings" : "🏆 Final Vote Results"}
        </div>
        {standings.length === 0 ? (
          <p className="text-xs text-gray-400 italic bg-black/40 p-2.5 rounded-lg border border-gray-800">
            No votes submitted for this match yet.
          </p>
        ) : (
          <div className="space-y-1.5">
            {standings.map((entry) => {
              const medal =
                entry.rank === 1
                  ? "🥇"
                  : entry.rank === 2
                    ? "🥈"
                    : entry.rank === 3
                      ? "🥉"
                      : `#${entry.rank}`;
              return (
                <div
                  key={entry.name}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${entry.rank === 1
                      ? "bg-amber-950/35 border-amber-500/45 text-white"
                      : "bg-black/45 border-gray-800 text-gray-200"
                    }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold shrink-0">{medal}</span>
                    <span className="font-bold truncate">{entry.name}</span>
                    {entry.wonTieBreaker && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/60 border border-amber-500/40 text-amber-200">
                        Tie-break ({entry.priorMotmAwards} awards)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono">
                    <span className="font-black text-amber-300">
                      {formatPts(entry.points)} pts
                    </span>
                    <span className="text-[11px] text-gray-400">
                      ({entry.voteCount} {entry.voteCount === 1 ? "vote" : "votes"}
                      {entry.supporterVotes > 0 ? ` · ${entry.supporterVotes}×1.5` : ""})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Individual Vote Audit ("Who voted for whom") */}
      {votes.length > 0 && (
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
            🕵️ Who voted for whom ({votes.length})
          </div>
          <div className="max-h-44 overflow-y-auto custom-scrollbar rounded-lg border border-gray-800 bg-black/50 divide-y divide-gray-800/70">
            {votes.map((v) => {
              const isSupporter = v.voterRole === "supporter_coach" || v.weight > 1.01;
              return (
                <div
                  key={v.id}
                  className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="font-semibold text-white">{v.voterName}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${isSupporter
                          ? "bg-cyan-950/80 border border-cyan-500/40 text-cyan-300"
                          : "bg-gray-800 text-gray-300"
                        }`}
                    >
                      {isSupporter ? "1.5x Coach/Supp" : "1x Player"}
                    </span>
                    <span className="text-gray-500">→</span>
                    <span className="font-bold text-amber-300">{v.votedFor}</span>
                  </div>
                  <span className="text-[10px] text-gray-500 font-mono shrink-0">
                    {formatTimeShort(v.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending Voters while open */}
      {data.votingOpen && pendingVoters.length > 0 && (
        <div className="text-[11px] text-gray-400 bg-black/35 p-2.5 rounded-lg border border-gray-800/80">
          <span className="font-semibold text-gray-300">Not voted yet ({pendingVoters.length}): </span>
          <span>
            {pendingVoters
              .map((p) => (p.role === "supporter_coach" ? `${p.name} (1.5x)` : p.name))
              .join(", ")}
          </span>
        </div>
      )}

      {feedback && (
        <div className="p-2.5 rounded-lg bg-emerald-950/70 border border-emerald-700/60 text-emerald-300 text-xs font-semibold">
          {feedback}
        </div>
      )}
    </div>
  );
}
