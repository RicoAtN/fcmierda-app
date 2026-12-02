"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { robotoSlab } from "@/lib/fonts";
import type { MotmMatchStatus } from "@/lib/motm-voting";

declare module "react" {
  interface DialogHTMLAttributes<T> {
    closedby?: "any" | "closerequest" | "none";
  }
}

export interface PlayerLookupItem {
  id: string;
  name: string;
  photo: string | null;
  number?: string | null;
}

const PIN_STORAGE_KEY = "fcmierda_motm_pin";

// Module-level short cache & in-flight deduplication to prevent duplicate fetches across re-renders / StrictMode
const motmClientCache = new Map<
  number,
  { data: MotmMatchStatus; fetchedAt: number; pinChecked: string }
>();
const motmInFlight = new Map<string, Promise<MotmMatchStatus | null>>();
const MOTM_CLIENT_CACHE_TTL_MS = 15_000;

function getVotedStorageKey(matchId: number) {
  return `fcmierda_motm_voted_${matchId}`;
}

function normalizeKey(name: string): string {
  return String(name || "")
    .replace(/^\s*#?\d+\.?\s*/, "")
    .trim()
    .toLowerCase();
}

function cleanDisplay(name: string): string {
  return String(name || "")
    .replace(/^\s*#?\d+\.?\s*/, "")
    .trim();
}

function formatPts(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function formatDeadlineEn(iso: string | null | undefined): string {
  if (!iso) return "tomorrow at 12:00 PM";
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

function getInitials(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N}\s]/gu, "").trim();
  if (!clean) return "⭐";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function MotmVotingSection({
  matchId,
  opponent,
  initialVotingOpen,
  initialVotingEndsAt,
  initialAdminOverride,
  initialWinner,
  attendance,
  supportCoach,
  playerMap,
  motmPhotoMap,
  getFallbackPlayerId,
  onWinnerResolved,
}: {
  matchId: number;
  opponent: string;
  initialVotingOpen?: boolean;
  initialVotingEndsAt?: string | null;
  initialAdminOverride?: boolean;
  initialWinner?: string;
  attendance: string[];
  supportCoach: string[];
  playerMap: Record<string, PlayerLookupItem>;
  motmPhotoMap: Record<string, string>;
  getFallbackPlayerId: (name: string) => number | undefined;
  onWinnerResolved?: (winnerName: string) => void;
}) {
  const uid = useId();
  const dialogId = `motm-dialog-${uid}`;
  const dialogTitleId = `motm-dialog-title-${uid}`;
  const pinInputId = `motm-pin-input-${uid}`;
  const pinHintId = `motm-pin-hint-${uid}`;

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pinFormRef = useRef<HTMLFormElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const otpAbortRef = useRef<AbortController | null>(null);
  const onWinnerResolvedRef = useRef(onWinnerResolved);

  useEffect(() => {
    onWinnerResolvedRef.current = onWinnerResolved;
  }, [onWinnerResolved]);

  const [status, setStatus] = useState<MotmMatchStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [showHowItWorks, setShowHowItWorks] = useState<boolean>(false);
  const [showPinAdminInfo, setShowPinAdminInfo] = useState<boolean>(false);

  // PIN & Voting Modal State
  const [savedPin, setSavedPin] = useState<string>("");
  const [pinVerified, setPinVerified] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>("");
  const [pinBusy, setPinBusy] = useState<boolean>(false);
  const [pinError, setPinError] = useState<string>("");

  const [selectedVoter, setSelectedVoter] = useState<string>("");
  const [selectedCandidate, setSelectedCandidate] = useState<string>("");
  const [voteBusy, setVoteBusy] = useState<boolean>(false);
  const [voteError, setVoteError] = useState<string>("");
  const [voteSuccessMsg, setVoteSuccessMsg] = useState<string>("");
  const [deviceVoteRecord, setDeviceVoteRecord] = useState<{
    voterName: string;
    votedFor: string;
  } | null>(null);

  const lookupPlayer = useCallback(
    (rawName: string) => {
      const key = rawName.trim().toLowerCase();
      const cleanKey = key.replace(/[^\p{L}\p{N}]/gu, "");
      const entry =
        playerMap[key] ||
        playerMap[cleanKey] ||
        Object.values(playerMap).find((p) => {
          const pKey = p.name.toLowerCase();
          const pClean = pKey.replace(/[^\p{L}\p{N}]/gu, "");
          return (
            pKey === key ||
            pClean === cleanKey ||
            pKey.startsWith(key) ||
            key.startsWith(pKey) ||
            (cleanKey.length >= 3 &&
              (pClean.startsWith(cleanKey) || cleanKey.startsWith(pClean)))
          );
        });
      const photo =
        motmPhotoMap[key] ||
        (cleanKey ? motmPhotoMap[cleanKey] : undefined) ||
        entry?.photo ||
        null;
      const id = entry?.id ?? getFallbackPlayerId(rawName);
      return { id, photo, number: entry?.number || null };
    },
    [playerMap, motmPhotoMap, getFallbackPlayerId]
  );

  // Load saved PIN & per-match voted state from localStorage + fetch match MOTM status ONCE per matchId
  useEffect(() => {
    let isCancelled = false;

    setVoteError("");
    setVoteSuccessMsg("");
    setSelectedVoter("");
    setSelectedCandidate("");

    let storedPin = "";
    try {
      storedPin = localStorage.getItem(PIN_STORAGE_KEY) || "";
      const rawVoted = localStorage.getItem(getVotedStorageKey(matchId));
      if (rawVoted) {
        const parsed = JSON.parse(rawVoted);
        setDeviceVoteRecord(parsed?.voterName ? parsed : null);
      } else {
        setDeviceVoteRecord(null);
      }
    } catch {
      setDeviceVoteRecord(null);
    }

    if (storedPin) {
      setSavedPin(storedPin);
      setPinInput(storedPin);
    }

    // Serve from short client cache if recently fetched for this matchId + pin
    const cached = motmClientCache.get(matchId);
    if (
      cached &&
      Date.now() - cached.fetchedAt < MOTM_CLIENT_CACHE_TTL_MS &&
      cached.pinChecked === storedPin
    ) {
      setStatus(cached.data);
      if (storedPin && cached.data.pinValid === true) {
        setPinVerified(true);
      }
      setLoading(false);
      return () => {
        isCancelled = true;
      };
    }

    setLoading(true);
    const flightKey = `${matchId}:${storedPin}`;
    let reqPromise = motmInFlight.get(flightKey);
    if (!reqPromise) {
      const qs = new URLSearchParams({ matchId: String(matchId) });
      if (storedPin) qs.set("pin", storedPin);
      reqPromise = fetch(`/api/motm?${qs.toString()}`, { cache: "no-store" })
        .then(async (res) => {
          if (!res.ok) return null;
          const data: MotmMatchStatus = await res.json();
          motmClientCache.set(matchId, {
            data,
            fetchedAt: Date.now(),
            pinChecked: storedPin,
          });
          return data;
        })
        .catch((err) => {
          console.warn("[MotmVotingSection] Could not load MOTM status:", err);
          return null;
        })
        .finally(() => {
          motmInFlight.delete(flightKey);
        });
      motmInFlight.set(flightKey, reqPromise);
    }

    reqPromise.then((data) => {
      if (isCancelled) return;
      if (data) {
        setStatus(data);

        if (storedPin && data.pinValid === true) {
          setPinVerified(true);
        } else if (storedPin && data.pinValid === false) {
          setPinVerified(false);
          setSavedPin("");
          setPinInput("");
          try {
            localStorage.removeItem(PIN_STORAGE_KEY);
          } catch {
            // ignore
          }
        }

        if (data.winner) {
          onWinnerResolvedRef.current?.(data.winner);
        }
      }
      setLoading(false);
    });

    return () => {
      isCancelled = true;
    };
  }, [matchId]);

  // Progressive enhancement fallback for <dialog closedby="any"> in browsers lacking closedBy (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || typeof HTMLDialogElement === "undefined") return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  const stopWebOtp = useCallback(() => {
    if (otpAbortRef.current) {
      otpAbortRef.current.abort();
      otpAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopWebOtp();
  }, [stopWebOtp]);

  const votingOpen = status ? status.votingOpen : Boolean(initialVotingOpen);
  const votingEndsAt = status ? status.votingEndsAt : initialVotingEndsAt;
  const adminOverride = status ? status.adminOverride : Boolean(initialAdminOverride);
  const winnerName = (status ? status.winner : initialWinner || "").trim();
  const topThree = status?.topThree || [];

  const fallbackTotalEligible = attendance.length + supportCoach.length;
  const totalVotes = status ? status.totalVotes : 0;
  const totalEligible = status ? status.totalEligible : fallbackTotalEligible;

  const votersList = useMemo(() => {
    if (status?.voters) return status.voters;
    return [
      ...attendance.map((n) => ({
        name: cleanDisplay(n),
        key: normalizeKey(n),
        role: "player" as const,
        weight: 1.0,
        hasVoted: false,
      })),
      ...supportCoach.map((n) => ({
        name: cleanDisplay(n),
        key: normalizeKey(n),
        role: "supporter_coach" as const,
        weight: 1.5,
        hasVoted: false,
      })),
    ];
  }, [status?.voters, attendance, supportCoach]);

  const playerVoters = useMemo(
    () => votersList.filter((v) => v.role === "player"),
    [votersList]
  );

  const supporterVoters = useMemo(
    () => votersList.filter((v) => v.role === "supporter_coach"),
    [votersList]
  );

  const candidatesList = status?.eligibleCandidates || attendance;
  const activeVoterObj = votersList.find(
    (v) => normalizeKey(v.name) === normalizeKey(selectedVoter)
  );
  const isUpdatingExistingVote = Boolean(activeVoterObj?.hasVoted);

  const openVotingModal = () => {
    setPinError("");
    setVoteError("");
    setVoteSuccessMsg("");
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }

    // Refresh MOTM status when opening the modal if cache is older than 5s so any recent
    // CMS additions to attending players or coaches/supporters appear immediately.
    const cached = motmClientCache.get(matchId);
    if (!cached || Date.now() - cached.fetchedAt > 5_000) {
      const qs = new URLSearchParams({ matchId: String(matchId) });
      if (savedPin) qs.set("pin", savedPin);
      fetch(`/api/motm?${qs.toString()}`, { cache: "no-store" })
        .then(async (res) => {
          if (!res.ok) return;
          const freshData: MotmMatchStatus = await res.json();
          motmClientCache.set(matchId, {
            data: freshData,
            fetchedAt: Date.now(),
            pinChecked: savedPin,
          });
          setStatus(freshData);
        })
        .catch(() => {});
    }

    // Optional progressive enhancement: start WebOTP listener if PIN step is active
    if (!pinVerified && typeof window !== "undefined" && "OTPCredential" in window) {
      stopWebOtp();
      const ac = new AbortController();
      otpAbortRef.current = ac;
      (navigator.credentials as any)
        .get({ otp: { transport: ["sms"] }, signal: ac.signal })
        .then((otp: any) => {
          if (otp?.code && pinInputRef.current) {
            const digits = String(otp.code).replace(/\D/g, "").slice(0, 4);
            setPinInput(digits);
            pinInputRef.current.value = digits;
            pinFormRef.current?.requestSubmit();
          }
        })
        .catch(() => {});
    }
  };

  const handleDialogClose = () => {
    stopWebOtp();
    if (dialogRef.current) {
      dialogRef.current.returnValue = "";
    }
  };

  const handlePinSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    stopWebOtp();
    const clean = pinInput.replace(/\D/g, "").trim();
    if (clean.length !== 4) {
      setPinError("Please enter a valid 4-digit PIN code.");
      return;
    }

    setPinBusy(true);
    setPinError("");
    try {
      const res = await fetch("/api/motm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: clean }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.valid) {
        setPinError(
          json.error ||
            "Incorrect PIN code. Contact Jordy, Alon, Victor, or Rico if you don't know it."
        );
        setShowPinAdminInfo(true);
        return;
      }

      setSavedPin(clean);
      setPinVerified(true);
      try {
        localStorage.setItem(PIN_STORAGE_KEY, clean);
      } catch {
        // ignore storage restrictions
      }
    } catch {
      setPinError("Network error while verifying PIN code. Please try again.");
    } finally {
      setPinBusy(false);
    }
  };

  const handleVoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVoter || !selectedCandidate) {
      setVoteError("Please select who you are and which player you are voting for.");
      return;
    }
    if (normalizeKey(selectedVoter) === normalizeKey(selectedCandidate)) {
      setVoteError("You cannot vote for yourself! Please pick a teammate.");
      return;
    }

    setVoteBusy(true);
    setVoteError("");
    try {
      const res = await fetch("/api/motm/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchId,
          pin: savedPin || pinInput.trim(),
          voterName: selectedVoter,
          candidateName: selectedCandidate,
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (json.invalidPin) {
          setPinVerified(false);
          setSavedPin("");
          try {
            localStorage.removeItem(PIN_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
        if (json.status) {
          setStatus(json.status);
        }
        setVoteError(json.error || "Could not save your vote.");
        return;
      }

      if (json.status) {
        setStatus(json.status);
        motmClientCache.set(matchId, {
          data: json.status,
          fetchedAt: Date.now(),
          pinChecked: savedPin || pinInput.trim(),
        });
      }
      if (json.winner) {
        onWinnerResolvedRef.current?.(json.winner);
      }

      const record = { voterName: selectedVoter, votedFor: selectedCandidate };
      setDeviceVoteRecord(record);
      try {
        localStorage.setItem(getVotedStorageKey(matchId), JSON.stringify(record));
      } catch {
        // ignore
      }

      if (json.autoFinalized && json.winner) {
        setVoteSuccessMsg(
          `🎉 Everyone has voted! ${json.winner} is your Man of the Match!`
        );
      } else if (json.isUpdate) {
        setVoteSuccessMsg(
          `✓ Vote updated! ${selectedVoter}'s vote is now set to ${selectedCandidate} (${
            json.weight === 1.5 ? "1.5x vote weight ⚡" : "1x"
          }).`
        );
      } else {
        setVoteSuccessMsg(
          `✓ Thanks ${selectedVoter}! Your vote (${
            json.weight === 1.5 ? "1.5x vote weight ⚡" : "1x"
          }) has been recorded.`
        );
      }

      setTimeout(() => {
        dialogRef.current?.close();
      }, 1400);
    } catch {
      setVoteError("Network error while submitting your vote. Please try again.");
    } finally {
      setVoteBusy(false);
    }
  };

  // Reusable "How MotM Voting Works" Info Panel
  const renderHowItWorksPanel = () =>
    showHowItWorks ? (
      <div className="mt-3 p-3.5 sm:p-4 rounded-xl bg-black/65 border border-amber-500/30 text-left text-xs text-gray-200 space-y-2 shadow-inner">
        <div className="font-bold text-amber-300 flex items-center justify-between">
          <span>ℹ️ How does Man of the Match voting work?</span>
          <button
            type="button"
            onClick={() => setShowHowItWorks(false)}
            className="text-gray-400 hover:text-white text-xs px-1.5 py-0.5 cursor-pointer"
            aria-label="Close guide"
          >
            ✕
          </button>
        </div>
        <ul className="space-y-1.5 text-[11px] sm:text-xs text-gray-300 leading-relaxed">
          <li className="flex items-start gap-2">
            <span className="text-amber-400 shrink-0">👥</span>
            <span>
              <strong className="text-white">Who can vote:</strong> Attending players, coaches, and supporters of this match can vote for any attending player.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-amber-400 shrink-0">🔄</span>
            <span>
              <strong className="text-white">Change your vote anytime:</strong> Changed your mind (or a teammate jokingly voted under your name)? Simply tap your name again while voting is open to update your vote. You cannot vote for yourself.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-amber-400 shrink-0">🔑</span>
            <span>
              <strong className="text-white">4-digit Team PIN:</strong> Enter the PIN once and your device remembers it for future matches. Don&apos;t know the PIN? Contact{" "}
              <strong className="text-amber-200">Jordy, Alon, Victor, or Rico</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-cyan-400 shrink-0">⚡</span>
            <span>
              <strong className="text-cyan-200">Coaches &amp; Supporters count 1.5x:</strong> A player vote counts for <strong>1 point</strong>, while a vote from an attending coach or supporter counts for <strong>1.5 points</strong> — making it decisive in close races!
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-emerald-400 shrink-0">⚖️</span>
            <span>
              <strong className="text-white">Tie-breaker rule:</strong> Tied on points? The award automatically goes to the player with the <strong>fewest prior Man of the Match awards</strong> so honors are shared fairly across the squad.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-amber-400 shrink-0">🔔</span>
            <span>
              <strong className="text-white">Winner announcement:</strong> As soon as everyone present has voted — or when the deadline is reached (default: next day at 12:00 PM) — the winner and Top 3 are announced automatically!
            </span>
          </li>
        </ul>
      </div>
    ) : null;

  return (
    <div id="motm-vote" className="mb-6 max-w-lg mx-auto w-full scroll-mt-24 sm:scroll-mt-28">
      {votingOpen ? (
        /* OPEN VOTING WIDGET */
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-amber-950/35 via-gray-900/95 to-black/80 border border-amber-500/40 shadow-lg text-center">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Voting Open
            </span>

            <button
              type="button"
              aria-expanded={showHowItWorks}
              onClick={() => setShowHowItWorks((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/50 hover:bg-gray-800 border border-amber-500/35 text-amber-200 text-[11px] font-semibold transition-colors cursor-pointer"
              title="How does Man of the Match voting work?"
            >
              <span aria-hidden="true">ℹ️</span>
              <span>How it works</span>
            </button>
          </div>

          <h4
            className={`text-lg sm:text-xl font-black text-white tracking-tight ${robotoSlab.className}`}
          >
            ⭐ Vote for FC Mierda Man of the Match
          </h4>
          <p className="text-xs text-gray-300 mt-1 leading-relaxed">
            Attending players (<strong className="text-white">1x</strong>) and coaches/supporters (
            <strong className="text-cyan-300">1.5x ⚡</strong>) can vote until{" "}
            <strong className="text-amber-300">{formatDeadlineEn(votingEndsAt)}</strong>.
          </p>

          {/* Vote Turnout Progress */}
          <div className="mt-3.5 mb-4 px-1">
            <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
              <span className="text-gray-300">Votes submitted</span>
              <span className="font-mono font-bold text-amber-300">
                {loading && !status ? "..." : `${totalVotes} / ${totalEligible} voted`}
              </span>
            </div>
            <progress
              className="resource-meter"
              value={totalVotes}
              max={Math.max(1, totalEligible)}
              style={
                {
                  "--progress-bar-fill": "#f59e0b",
                } as React.CSSProperties
              }
            >
              {totalVotes} of {totalEligible}
            </progress>
          </div>

          {/* Primary Vote / Change Vote Button */}
          {deviceVoteRecord ? (
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 text-xs font-bold">
                <span>✓</span>
                <span>
                  Voted as <strong>{deviceVoteRecord.voterName}</strong> →{" "}
                  <strong className="text-amber-300">{deviceVoteRecord.votedFor}</strong>
                </span>
              </div>
              <div>
                <button
                  type="button"
                  onClick={openVotingModal}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-gray-800 hover:bg-gray-700 border border-amber-500/50 text-amber-200 hover:text-white font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer"
                >
                  <span>🔄</span>
                  <span>Change Vote / Vote Again</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={openVotingModal}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-gray-950 font-black text-sm shadow-lg shadow-amber-500/20 hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
            >
              <span>🗳️</span>
              <span>Vote MotM</span>
            </button>
          )}

          {adminOverride && winnerName && (
            <div className="mt-3 text-[11px] text-amber-200/90 bg-black/40 border border-amber-500/25 rounded-lg px-3 py-1.5">
              👑 Provisionally assigned by Team Captain: <strong>{winnerName}</strong>
            </div>
          )}

          {renderHowItWorksPanel()}
        </div>
      ) : (
        /* CLOSED / ANNOUNCED WINNER + TOP 3 PODIUM */
        <div className="space-y-3">
          {winnerName ? (
            (() => {
              const { id: motmId, photo: motmPhoto, number: motmNumber } =
                lookupPlayer(winnerName);
              const cardInner = (
                <>
                  <div className="shrink-0 relative">
                    {motmPhoto ? (
                      <div className="w-12 h-12 sm:w-14 sm:h-14 relative rounded-full overflow-hidden border-2 border-amber-400/80 shadow-md bg-gray-950 group-hover:scale-105 group-hover:border-amber-300 transition-transform duration-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={motmPhoto}
                          alt={winnerName}
                          className="w-full h-full object-cover"
                          style={{ objectPosition: "center 35%" }}
                        />
                      </div>
                    ) : (
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-amber-950/70 border-2 border-amber-400/80 flex items-center justify-center text-sm sm:text-base font-black font-mono text-amber-300 shadow-md group-hover:scale-105 transition-transform duration-200">
                        {getInitials(winnerName)}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-start text-left min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-amber-400 uppercase tracking-wider flex-wrap">
                      <span>⭐</span>
                      <span>Man of the Match</span>
                      {adminOverride && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/60 border border-amber-500/35 text-amber-200 normal-case font-bold">
                          Captain&apos;s Pick
                        </span>
                      )}
                    </div>
                    <div className="text-base sm:text-lg font-black text-white group-hover:text-amber-200 transition-colors truncate mt-0.5 flex items-center gap-1.5">
                      <span>{winnerName}</span>
                      {motmNumber && (
                        <span className="text-xs font-mono font-bold text-amber-300/90 bg-black/50 px-2 py-0.5 rounded-md border border-amber-400/30">
                          #{motmNumber}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              );

              return motmId !== undefined ? (
                <Link
                  href={`/team?playerId=${motmId}#player-bio`}
                  className="group p-3.5 sm:p-4 rounded-2xl bg-amber-950/25 hover:bg-amber-950/40 border border-amber-500/35 hover:border-amber-400/60 flex items-center justify-center gap-3 sm:gap-4 text-center shadow-md hover:shadow-amber-500/10 max-w-md mx-auto transition-all duration-200 cursor-pointer"
                  title={`View ${winnerName}'s bio`}
                >
                  {cardInner}
                </Link>
              ) : (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-950/25 border border-amber-500/35 flex items-center justify-center gap-3 sm:gap-4 text-center shadow-md max-w-md mx-auto">
                  {cardInner}
                </div>
              );
            })()
          ) : (
            <div className="p-3.5 rounded-2xl bg-gray-950/70 border border-gray-800 text-xs text-gray-400 text-center">
              Man of the Match voting has closed (no votes submitted).
            </div>
          )}

          {/* Top 3 Voting Results Podium */}
          {topThree.length > 0 && (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-black/45 border border-gray-800 shadow-inner max-w-md mx-auto">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <span>🏆</span>
                  <span>Top 3 Team Vote Results</span>
                </span>
                <button
                  type="button"
                  aria-expanded={showHowItWorks}
                  onClick={() => setShowHowItWorks((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-300 text-[10px] font-semibold transition-colors cursor-pointer"
                  title="Scoring rules & 1.5x supporter weight"
                >
                  <span aria-hidden="true">ℹ️</span>
                  <span>Scoring rules</span>
                </button>
              </div>

              <div className="space-y-1.5">
                {topThree.map((item) => {
                  const medal =
                    item.rank === 1 ? "🥇" : item.rank === 2 ? "🥈" : "🥉";
                  const isFirst = item.rank === 1;
                  return (
                    <div
                      key={item.name}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                        isFirst
                          ? "bg-amber-950/30 border-amber-500/45 text-white font-bold"
                          : "bg-gray-900/60 border-gray-800 text-gray-200"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm shrink-0">{medal}</span>
                        <span className="truncate">{item.name}</span>
                        {item.wonTieBreaker && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/60 border border-amber-500/40 text-amber-200 font-semibold shrink-0"
                            title="Tied on points: decided by fewest prior Man of the Match awards"
                          >
                            ⚖️ Tie-break
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono">
                        <span
                          className={`font-black ${
                            isFirst ? "text-amber-300" : "text-gray-100"
                          }`}
                        >
                          {formatPts(item.points)} pts
                        </span>
                        <span className="text-[11px] text-gray-400">
                          ({item.voteCount} {item.voteCount === 1 ? "vote" : "votes"}
                          {item.supporterVotes > 0 ? " ⚡" : ""})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {renderHowItWorksPanel()}
            </div>
          )}
        </div>
      )}

      {/* NATIVE MODAL <dialog> FOR PIN + VOTING (no role="dialog" or aria-modal per modern-web-guidance) */}
      <dialog
        ref={dialogRef}
        id={dialogId}
        closedby="any"
        aria-labelledby={dialogTitleId}
        onClose={handleDialogClose}
        className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-2xl bg-gray-950 border border-amber-500/45 text-white p-0 shadow-2xl [&[open]]:flex [&[open]]:flex-col max-h-[88dvh] overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-950/50 to-gray-900 border-b border-gray-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h1
              id={dialogTitleId}
              className={`text-base sm:text-lg font-extrabold text-white truncate ${robotoSlab.className}`}
            >
              ⭐ Vote for Man of the Match
            </h1>
            <p className="text-[11px] text-amber-300/90 truncate">
              FC Mierda vs {opponent}
            </p>
          </div>
          <form method="dialog">
            <button
              value="cancel"
              aria-label="Close voting dialog"
              className="w-8 h-8 rounded-full bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-300 hover:text-white flex items-center justify-center text-sm font-bold transition-colors cursor-pointer"
            >
              ✕
            </button>
          </form>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto custom-scrollbar space-y-4 text-left">
          {!pinVerified ? (
            /* STEP 1: SINGLE 4-DIGIT PIN FORM (sms-otp-form pattern) */
            <form
              ref={pinFormRef}
              method="POST"
              action="/api/motm"
              onSubmit={handlePinSubmit}
              className="space-y-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor={pinInputId}
                    className="text-xs sm:text-sm font-bold text-amber-300"
                  >
                    🔑 Enter the 4-digit PIN code
                  </label>
                  <button
                    type="button"
                    aria-expanded={showPinAdminInfo}
                    onClick={() => setShowPinAdminInfo((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-900 hover:bg-gray-800 border border-gray-700 text-amber-200 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    <span aria-hidden="true">ℹ️</span>
                    <span>Don&apos;t know the PIN?</span>
                  </button>
                </div>

                {/* Hint placed ABOVE the input so mobile keyboards/autofill never obscure it */}
                <p id={pinHintId} className="text-xs text-gray-300 leading-relaxed mb-2.5">
                  Enter the 4-digit team PIN once to vote. Your device automatically remembers it for future matches.
                </p>

                {showPinAdminInfo && (
                  <div className="mb-3 p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 text-xs text-amber-100 leading-relaxed">
                    <strong>Don&apos;t know the PIN code?</strong> Reach out to one of the team admins:{" "}
                    <strong className="text-amber-300">Jordy, Alon, Victor, or Rico</strong>.
                  </div>
                )}

                <input
                  ref={pinInputRef}
                  type="text"
                  id={pinInputId}
                  name="pin"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{4}"
                  maxLength={4}
                  aria-describedby={pinHintId}
                  value={pinInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setPinInput(digits);
                    if (pinError) setPinError("");
                  }}
                  placeholder="••••"
                  autoFocus
                  required
                  className="w-full rounded-xl border border-amber-500/50 bg-black/80 px-4 py-3 text-xl font-mono font-black tracking-[0.4em] text-center text-amber-200 min-h-[48px] focus:border-amber-400 focus:ring-1 focus:ring-amber-400 outline-none"
                />
              </div>

              {pinError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs font-semibold">
                  {pinError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="px-4 py-2.5 rounded-full bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-300 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pinBusy || pinInput.length !== 4}
                  className="px-6 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-gray-950 font-black text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  {pinBusy ? "Verifying..." : "Continue →"}
                </button>
              </div>
            </form>
          ) : (
            /* STEP 2: SELECT WHO YOU ARE & WHO YOU VOTE FOR */
            <form onSubmit={handleVoteSubmit} className="space-y-5">
              {/* Sub-step A: Who are you? */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs sm:text-sm font-bold text-white">
                    1. Who are you?{" "}
                    <span className="text-gray-400 font-normal">(Tap your name — can update anytime)</span>
                  </label>
                  <span className="text-[10px] text-emerald-400 font-semibold shrink-0">
                    🔑 PIN verified
                  </span>
                </div>

                {/* Group A1: Attending Players (1x) */}
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5 flex items-center gap-1.5">
                    <span>⚽</span>
                    <span>Attending Players (1x)</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {playerVoters.map((voter) => {
                      const isSelected =
                        normalizeKey(selectedVoter) === normalizeKey(voter.name);
                      return (
                        <button
                          key={voter.key}
                          type="button"
                          onClick={() => {
                            setSelectedVoter(voter.name);
                            if (normalizeKey(selectedCandidate) === normalizeKey(voter.name)) {
                              setSelectedCandidate("");
                            }
                            setVoteError("");
                          }}
                          className={`px-3 py-2 rounded-xl border text-left transition-all text-xs flex flex-col justify-between gap-1 cursor-pointer ${
                            isSelected
                              ? "bg-emerald-950/90 border-emerald-400 text-white shadow-md ring-1 ring-emerald-400/50"
                              : voter.hasVoted
                              ? "bg-emerald-950/25 hover:bg-emerald-950/45 border-emerald-500/35 hover:border-emerald-400/60 text-gray-100"
                              : "bg-black/60 hover:bg-gray-900 border-gray-800 hover:border-gray-600 text-gray-200"
                          }`}
                        >
                          <span className="font-bold truncate w-full">{voter.name}</span>
                          <span
                            className={`text-[10px] font-semibold ${
                              voter.hasVoted ? "text-emerald-400" : "text-gray-400"
                            }`}
                          >
                            {voter.hasVoted ? "✓ Voted · tap to change" : "Player (1x)"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Group A2: Attending Supporters & Coaches (1.5x) — ONLY those recorded for this match */}
                {supporterVoters.length > 0 ? (
                  <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-500/30 space-y-2.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <span>📣</span>
                      <span>Attending Supporters &amp; Coaches (⚡ 1.5x Vote Weight)</span>
                    </span>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {supporterVoters.map((voter) => {
                        const isSelected =
                          normalizeKey(selectedVoter) === normalizeKey(voter.name);
                        return (
                          <button
                            key={voter.key}
                            type="button"
                            onClick={() => {
                              setSelectedVoter(voter.name);
                              if (normalizeKey(selectedCandidate) === normalizeKey(voter.name)) {
                                setSelectedCandidate("");
                              }
                              setVoteError("");
                            }}
                            className={`px-3 py-2 rounded-xl border text-left transition-all text-xs flex flex-col justify-between gap-1 cursor-pointer ${
                              isSelected
                                ? "bg-cyan-900/80 border-cyan-300 text-white shadow-md ring-1 ring-cyan-300/60"
                                : voter.hasVoted
                                ? "bg-cyan-950/50 hover:bg-cyan-900/50 border-cyan-400/45 text-cyan-100"
                                : "bg-black/60 hover:bg-cyan-950/50 border-cyan-500/35 hover:border-cyan-400 text-cyan-100"
                            }`}
                          >
                            <span className="font-bold truncate w-full">{voter.name}</span>
                            <span className="text-[10px] font-semibold text-cyan-300">
                              {voter.hasVoted ? "✓ Voted · 1.5x · change" : "⚡ Coach/Supp (1.5x)"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-400 px-1 leading-snug">
                    📣 No attending coaches or supporters listed for this match. Team admins can add them via <strong className="text-gray-300">Edit Match</strong>.
                  </p>
                )}

                {/* Contextual Selected Voter Banners */}
                {activeVoterObj?.role === "supporter_coach" && (
                  <div className="p-2.5 rounded-xl bg-cyan-950/50 border border-cyan-500/40 text-cyan-200 text-xs font-medium">
                    ⚡ Voting as supporter/coach <strong className="text-white">{activeVoterObj.name}</strong>: your vote counts for{" "}
                    <strong className="text-white">1.5 points</strong> and can decide a tie!
                  </div>
                )}

                {selectedVoter && isUpdatingExistingVote && (
                  <div className="p-2.5 rounded-xl bg-amber-950/45 border border-amber-500/40 text-amber-200 text-xs font-medium">
                    🔄 <strong className="text-white">{selectedVoter}</strong> already has a vote recorded. Submitting below will replace that previous vote.
                  </div>
                )}
              </div>

              {/* Sub-step B: Who do you vote for? */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-white mb-2">
                  2. Who is your Man of the Match?
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {candidatesList.map((candName) => {
                    const isSelf =
                      Boolean(selectedVoter) &&
                      normalizeKey(selectedVoter) === normalizeKey(candName);
                    const isPicked =
                      normalizeKey(selectedCandidate) === normalizeKey(candName);
                    const { photo } = lookupPlayer(candName);

                    return (
                      <button
                        key={candName}
                        type="button"
                        disabled={isSelf}
                        onClick={() => {
                          setSelectedCandidate(candName);
                          setVoteError("");
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                          isSelf
                            ? "bg-gray-900/40 border-gray-800/60 text-gray-600 cursor-not-allowed opacity-55"
                            : isPicked
                            ? "bg-amber-950/60 border-amber-400 text-white shadow-md ring-1 ring-amber-400/50 cursor-pointer"
                            : "bg-black/60 hover:bg-gray-900 border-gray-800 hover:border-amber-500/40 text-gray-200 cursor-pointer"
                        }`}
                      >
                        {photo ? (
                          <div className="w-8 h-8 rounded-full overflow-hidden border border-amber-400/50 shrink-0 bg-gray-900">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photo}
                              alt=""
                              className="w-full h-full object-cover"
                              style={{ objectPosition: "center 35%" }}
                            />
                          </div>
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-gray-800 border border-gray-700 flex items-center justify-center text-[10px] font-black font-mono text-amber-300 shrink-0">
                            {getInitials(candName)}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">{candName}</div>
                          <div className="text-[10px] text-gray-400 truncate">
                            {isSelf
                              ? "Cannot vote for self"
                              : isPicked
                              ? "⭐ Selected"
                              : "Select player"}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {voteError && (
                <div className="p-3 rounded-xl bg-rose-950/75 border border-rose-500/50 text-rose-200 text-xs font-semibold">
                  {voteError}
                </div>
              )}

              {voteSuccessMsg && (
                <div className="p-3 rounded-xl bg-emerald-950/85 border border-emerald-500/60 text-emerald-200 text-xs font-bold">
                  {voteSuccessMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="px-4 py-2.5 rounded-full bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-300 transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={
                    voteBusy ||
                    Boolean(voteSuccessMsg) ||
                    !selectedVoter ||
                    !selectedCandidate
                  }
                  className="px-6 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-50 text-gray-950 font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer"
                >
                  {voteBusy
                    ? "Saving vote..."
                    : selectedCandidate
                    ? isUpdatingExistingVote
                      ? `🔄 Update Vote for ${selectedCandidate}`
                      : `⭐ Vote for ${selectedCandidate}`
                    : "Select a player to vote"}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </div>
  );
}
