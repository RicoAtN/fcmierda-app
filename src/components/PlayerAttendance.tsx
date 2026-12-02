"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { robotoSlab } from "@/lib/fonts";
import AvailabilityPushModal from "@/components/AvailabilityPushModal";
import DatabaseUnavailableNotice from "@/components/DatabaseUnavailableNotice";
import { syncPushSubscription, getActualPushSubscription } from "@/lib/push-sync";
import {
  LONG_TERM_STATUS_OPTIONS,
  isLongTermStatus,
  toLongTermAttendanceValue,
} from "@/lib/long-term-status";

type UiPlayer = {
  key: string;
  name: string;
  number?: string;
  longTermStatus?: string | null;
};
type Substitute = { name: string; status: string };

interface PlayerAttendanceProps {
  onGameDataLoaded?: (game: { date: string; kickoff: string; opponent: string }) => void;
}

function getStatusSelectBorder(status?: string) {
  if (isLongTermStatus(status)) {
    return "border-rose-400/65 bg-rose-950/35 text-rose-200";
  }
  switch (status) {
    case "present":
      return "border-emerald-500/60 text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.15)]";
    case "not sure":
      return "border-amber-500/60 text-amber-300";
    case "absent":
      return "border-rose-500/60 text-rose-300";
    case "supporter":
    case "coach":
      return "border-blue-500/60 text-blue-300";
    default:
      return "border-gray-700/80 text-gray-300 hover:border-gray-600";
  }
}

export default function PlayerAttendance({ onGameDataLoaded }: PlayerAttendanceProps) {
  const router = useRouter();

  const [form, setForm] = useState({
    date: "",
    kickoff: "",
    opponent: "",
    location: "Alexandria 66 Rotterdam",
    competition: "",
    note: "",
  });
  const [playersData, setPlayersData] = useState<UiPlayer[]>([]);
  const [attendance, setAttendance] = useState<Record<string, string>>({});
  const [subs, setSubs] = useState<Substitute[]>([{ name: "", status: "unknown" }]);
  const [knownSubs, setKnownSubs] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [dbOffline, setDbOffline] = useState(false);
  const [status, setStatus] = useState("");
  const [showPushModal, setShowPushModal] = useState(false);

  // Helper to check if user is already subscribed to push notifications (non-blocking)
  async function checkIsSubscribed(): Promise<boolean> {
    if (typeof window === "undefined") return false;

    // 1. Browser Notification permission granted
    if ("Notification" in window && Notification.permission === "granted") {
      syncPushSubscription().catch(() => {});
      return true;
    }

    // 2. Active service worker push subscription
    const sub = await getActualPushSubscription();
    if (sub) {
      syncPushSubscription().catch(() => {});
      return true;
    }

    // 3. Local storage v2 subscription flag fallback
    if (localStorage.getItem("fcmierda_push_v2_subscribed") === "true") {
      return true;
    }

    return false;
  }

  // normalize keys like "#12 John Doe" => "John Doe"
  function normalizeKey(k: string) {
    return String(k || "").replace(/^#\d+\s*/, "").trim();
  }

  function extractNumber(n?: number | string, name?: string) {
    if (n !== undefined && n !== null && `${n}`.trim() !== "") return `${n}`;
    const m = name?.match(/^\s*#?(\d+)\b/);
    return m ? m[1] : undefined;
  }

  function stripLeadingNumber(name: string) {
    return name.replace(/^\s*#?\d+\.?\s*/, "").trim();
  }

  // ensure there is always an empty row at the end when last row is filled
  function ensureTrailingEmptyRow(next: Substitute[]) {
    const last = next[next.length - 1];
    const lastFilled =
      (last?.name?.trim()?.length ?? 0) > 0 ||
      (last?.status && last.status !== "unknown");
    if (lastFilled) next.push({ name: "", status: "unknown" });
    return next;
  }

  function updateSub(i: number, patch: Partial<Substitute>) {
    setSubs((prev) => {
      const next = prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s));
      return ensureTrailingEmptyRow([...next]);
    });
  }

  function removeSub(i: number) {
    setSubs((prev) => {
      const next = prev.filter((_, idx) => idx !== i);
      return next.length ? ensureTrailingEmptyRow([...next]) : [{ name: "", status: "unknown" }];
    });
  }

  // Hydrate from session storage or local storage immediately on initial mount (0ms instant render)
  useEffect(() => {
    try {
      const getCached = (key: string) => {
        return sessionStorage.getItem(key) || localStorage.getItem(key);
      };

      const cachedPlayers = getCached("fcmierda_players_cache");
      const cachedSubs = getCached("fcmierda_known_subs_cache");
      const cachedNextGame = getCached("fcmierda_nextgame_cache");
      const cachedAttendance = getCached("fcmierda_attendance_cache");

      if (cachedPlayers) {
        const parsedPlayers = JSON.parse(cachedPlayers);
        if (Array.isArray(parsedPlayers) && parsedPlayers.length > 0) {
          setPlayersData(parsedPlayers);
          setIsLoading(false);
        }
      }
      if (cachedSubs) {
        const parsedSubs = JSON.parse(cachedSubs);
        if (Array.isArray(parsedSubs)) setKnownSubs(parsedSubs);
      }
      if (cachedNextGame) {
        const parsedNextGame = JSON.parse(cachedNextGame);
        if (parsedNextGame) {
          setForm(parsedNextGame);
          onGameDataLoaded?.({
            date: parsedNextGame.date || "",
            kickoff: parsedNextGame.kickoff || "",
            opponent: parsedNextGame.opponent || "",
          });
        }
      }
      if (cachedAttendance) {
        const parsedAtt = JSON.parse(cachedAttendance);
        if (parsedAtt) setAttendance(parsedAtt);
      }
    } catch {
      // ignore
    }
  }, []);

  // Fetch latest players (lightweight namesOnly) and next game in parallel
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        // Parallel requests using lightweight ?namesOnly=true for minimal payload and sub-50ms latency
        const [resStats, resNext] = await Promise.all([
          fetch(`/api/player-statistics?namesOnly=true`, { cache: "no-store" }),
          fetch(`/api/next-game?fresh=1`, { cache: "no-store" }),
        ]);

        const statsJson = await resStats.json().catch(() => ({}));
        const dataNext = await resNext.json().catch(() => ({}));

        if (!isMounted) return;

        if (dataNext?.dbUnavailable || !resStats.ok || !resNext.ok) {
          setDbOffline(true);
        }

        const rawStats = statsJson?.data || [];

        // Process Players
        const mains = (rawStats || []).filter((p: any) => p?.main_player === true);
        const nonMains = (rawStats || []).filter((p: any) => p?.main_player !== true);

        const fetchedPlayers: UiPlayer[] = mains
          .map((p: any) => {
            const rawName = String(p?.player_name ?? "");
            const name = stripLeadingNumber(rawName);
            const number = extractNumber(p?.player_number, rawName);
            const longTermStatus = p?.long_term_status ? String(p.long_term_status) : null;
            return { key: name, name, number, longTermStatus };
          })
          .filter((p: UiPlayer) => p.name.length);

        if (fetchedPlayers.length > 0) {
          setPlayersData(fetchedPlayers);
        }

        const fetchedSubs = nonMains
          .map((p: any) => stripLeadingNumber(String(p?.player_name ?? "")))
          .filter((name: string) => name.length > 0);
        if (fetchedSubs.length > 0) {
          setKnownSubs(fetchedSubs);
        }

        // Process Next Game
        if (dataNext?.opponent) {
          const nextGameData = {
            date: dataNext?.date || "",
            kickoff: dataNext?.kickoff || "",
            opponent: dataNext?.opponent || "",
            location: dataNext?.location || "Alexandria 66 Rotterdam",
            competition: dataNext?.competition || "",
            note: dataNext?.note || "",
          };

          setForm(nextGameData);
          onGameDataLoaded?.({
            date: nextGameData.date,
            kickoff: nextGameData.kickoff,
            opponent: nextGameData.opponent,
          });

          const incoming = (dataNext?.attendance || {}) as Record<string, string>;
          const normalizedIncoming: Record<string, string> = Object.fromEntries(
            Object.entries(incoming).map(([k, v]) => [normalizeKey(k), String(v || "unknown")])
          );

          // Merge fetched players with existing attendance & persistent long-term status
          const initialAttendance = { ...normalizedIncoming };
          fetchedPlayers.forEach((p) => {
            const ltVal = toLongTermAttendanceValue(p.longTermStatus);
            const cur = initialAttendance[p.key];
            if (ltVal && (!cur || cur === "unknown" || cur === "absent" || isLongTermStatus(cur))) {
              initialAttendance[p.key] = ltVal;
            } else if (!cur) {
              initialAttendance[p.key] = "unknown";
            }
          });
          setAttendance(initialAttendance);

          // Hydrate substitutes from attendance data for players not in the main squad
          const mainPlayerKeys = new Set(fetchedPlayers.map((p) => p.key));
          const loadedSubs: Substitute[] = Object.entries(normalizedIncoming)
            .filter(([name, status]) => !mainPlayerKeys.has(name) && status !== "unknown")
            .map(([name, status]) => ({ name, status }));

          setSubs(
            ensureTrailingEmptyRow(loadedSubs.length > 0 ? loadedSubs : [{ name: "", status: "unknown" }])
          );

          // Save fresh data into session and local storage for instant future loads
          try {
            const playersStr = JSON.stringify(fetchedPlayers);
            const subsStr = JSON.stringify(fetchedSubs);
            const nextGameStr = JSON.stringify(nextGameData);
            const attStr = JSON.stringify(initialAttendance);

            sessionStorage.setItem("fcmierda_players_cache", playersStr);
            sessionStorage.setItem("fcmierda_known_subs_cache", subsStr);
            sessionStorage.setItem("fcmierda_nextgame_cache", nextGameStr);
            sessionStorage.setItem("fcmierda_attendance_cache", attStr);

            localStorage.setItem("fcmierda_players_cache", playersStr);
            localStorage.setItem("fcmierda_known_subs_cache", subsStr);
            localStorage.setItem("fcmierda_nextgame_cache", nextGameStr);
            localStorage.setItem("fcmierda_attendance_cache", attStr);
          } catch {
            // ignore
          }
        } else if (fetchedPlayers.length > 0) {
          const fallbackAttendance: Record<string, string> = {};
          fetchedPlayers.forEach((p) => {
            fallbackAttendance[p.key] = toLongTermAttendanceValue(p.longTermStatus) || "unknown";
          });
          setAttendance(fallbackAttendance);
        }
      } catch (e: any) {
        if (isMounted) {
          setDbOffline(true);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving) return;

    setIsSaving(true);
    setStatus("Saving...");

    const cleanedSubs = subs
      .filter(
        (s) =>
          (s.name?.trim()?.length ?? 0) > 0 ||
          (s.status && s.status !== "unknown")
      )
      .map((s) => ({ name: s.name.trim(), status: s.status || "unknown" }));

    const mainPlayerKeys = new Set(playersData.map((p) => p.key));
    const mergedAttendance: Record<string, string> = {};

    for (const [key, val] of Object.entries(attendance)) {
      if (mainPlayerKeys.has(key)) {
        mergedAttendance[key] = val;
      }
    }

    for (const s of cleanedSubs) {
      if (s.name) mergedAttendance[s.name] = s.status;
    }

    // Europe/Amsterdam timestamp
    const now = new Date();
    const amsTime = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
    const hour = amsTime.getHours().toString().padStart(2, "0");
    const minute = amsTime.getMinutes().toString().padStart(2, "0");
    const day = amsTime.toLocaleString("en-US", { weekday: "short", timeZone: "Europe/Amsterdam" });
    const date = amsTime.getDate().toString().padStart(2, "0");
    const month = (amsTime.getMonth() + 1).toString().padStart(2, "0");
    const year = amsTime.getFullYear();
    const timestamp = `${hour}:${minute} ${day} ${date}-${month}-${year}`;

    try {
      const res = await fetch("/api/next-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attendance: mergedAttendance,
          attendanceOnly: true,
          syncLongTerm: true,
          timestamp,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to save availability");
      }

      setStatus("✓ Availability successfully saved!");

      // Update local session & persistent cache with newest attendance
      try {
        const mergedStr = JSON.stringify(mergedAttendance);
        sessionStorage.setItem("fcmierda_attendance_cache", mergedStr);
        localStorage.setItem("fcmierda_attendance_cache", mergedStr);
      } catch {
        // ignore
      }

      const isSubscribed = await checkIsSubscribed();
      if (isSubscribed) {
        setTimeout(() => {
          window.location.href = "/fixtures#next-game";
        }, 400);
      } else {
        // Show push notification call-to-action modal
        setShowPushModal(true);
        setIsSaving(false);
      }
    } catch {
      setStatus("⚠️ Failed to save. Database is temporarily offline or in quota cooldown.");
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-left">
      {dbOffline && (
        <DatabaseUnavailableNotice
          title="Attendance Server Cooldown"
          description="The live squad roster and availability cannot be updated because database protections are active. Changes made right now cannot be saved until connection is restored."
          className="mb-3 text-left"
        />
      )}

      <div>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-base sm:text-lg font-bold text-white">Players</h3>
          <span
            className="inline-flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold text-emerald-300 bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-500/40"
            title="Exempted from login for now"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            No login required
          </span>
        </div>
        <p className="text-xs text-gray-400 mb-2.5 leading-relaxed">
          Update your status for this match, or choose a{" "}
          <span className="text-gray-300 font-medium">Long-Term Absent</span> reason in the dropdown so it stays active across future matches until changed.
        </p>

        {isLoading && playersData.length === 0 ? (
          /* Sleek Skeleton Loading Grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
            {Array.from({ length: 14 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 bg-gray-900 border border-gray-800 rounded-lg p-2 animate-pulse"
              >
                <div className="h-4 bg-gray-700/60 rounded w-28 sm:w-32"></div>
                <div className="h-7 bg-gray-700/80 rounded w-[140px] sm:w-[152px]"></div>
              </div>
            ))}
          </div>
        ) : (
          /* Players Grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
            {playersData.map((p, idx) => {
              const currentStatus = attendance[p.key] ?? "unknown";
              const isLt = isLongTermStatus(currentStatus);
              const selectId = `player-availability-${idx}`;

              return (
                <div
                  key={p.key}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
                    isLt
                      ? "bg-rose-950/15 border-rose-500/30 hover:border-rose-500/45"
                      : "bg-gray-900 border-gray-800 hover:border-gray-700"
                  }`}
                >
                  <label
                    htmlFor={selectId}
                    className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer py-0.5"
                  >
                    {p.number ? (
                      <span className="font-mono font-bold text-xs text-amber-400 shrink-0">
                        #{p.number}.
                      </span>
                    ) : null}
                    <span className="font-medium text-gray-100 text-xs sm:text-sm truncate">
                      {p.name}
                    </span>
                    {isLt && (
                      <span
                        className="inline-flex items-center px-1 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] leading-none text-rose-300 shrink-0"
                        title="Long-term status — stays active across future match resets"
                      >
                        📌
                      </span>
                    )}
                  </label>
                  <select
                    id={selectId}
                    name={`attendance_${p.key}`}
                    value={currentStatus}
                    onChange={(e) => setAttendance({ ...attendance, [p.key]: e.target.value })}
                    className={`py-1 px-2 rounded-md bg-black/80 border text-xs sm:text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 transition-colors cursor-pointer w-[144px] sm:w-[154px] shrink-0 ${getStatusSelectBorder(
                      currentStatus
                    )}`}
                  >
                    <optgroup label="This Match" className="bg-gray-950 text-gray-400">
                      <option value="unknown" className="bg-gray-950 text-gray-300">⚪ Unknown</option>
                      <option value="present" className="bg-gray-950 text-emerald-300">🟢 Present</option>
                      <option value="not sure" className="bg-gray-950 text-amber-300">🟠 Not sure</option>
                      <option value="absent" className="bg-gray-950 text-rose-300">🔴 Absent</option>
                      <option value="supporter" className="bg-gray-950 text-blue-300">🔵 Supporter</option>
                      <option value="coach" className="bg-gray-950 text-cyan-300">🧢 Coach</option>
                    </optgroup>
                    <optgroup label="Long-Term Absent (persists)" className="bg-gray-950 text-rose-300">
                      {LONG_TERM_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value} className="bg-gray-950 text-rose-200">
                          {opt.emoji} {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Substitutes Section */}
      <div className="pt-4 border-t border-gray-800">
        <h3 className="text-sm sm:text-base font-bold text-white mb-1">Substitutes</h3>
        <p className="text-xs text-gray-400 mb-2">
          Add any guest players or substitutes joining for this match.
        </p>

        <datalist id="known-subs-list">
          {knownSubs.map((name, idx) => (
            <option key={idx} value={name} />
          ))}
        </datalist>

        <div className="space-y-1.5 sm:space-y-2">
          {subs.map((s, i) => (
            <div key={i} className="flex items-center gap-2 p-1.5 rounded-lg bg-gray-900 border border-gray-800">
              <input
                type="text"
                list="known-subs-list"
                value={s.name}
                onChange={(e) => updateSub(i, { name: e.target.value })}
                placeholder="Substitute name"
                className="flex-1 py-1 px-2 rounded bg-black/80 border border-gray-700 focus:border-emerald-400 text-white text-xs sm:text-sm outline-none placeholder:text-gray-500"
              />
              <select
                value={s.status ?? "unknown"}
                onChange={(e) => updateSub(i, { status: e.target.value })}
                className={`py-1 px-2 rounded bg-black/80 border text-xs sm:text-sm font-medium outline-none transition-colors cursor-pointer min-w-[105px] sm:min-w-[120px] shrink-0 ${getStatusSelectBorder(
                  s.status
                )}`}
              >
                <option value="unknown" className="bg-gray-950 text-gray-300">⚪ Unknown</option>
                <option value="present" className="bg-gray-950 text-emerald-300">🟢 Present</option>
                <option value="not sure" className="bg-gray-950 text-amber-300">🟠 Not sure</option>
                <option value="absent" className="bg-gray-950 text-rose-300">🔴 Absent</option>
                <option value="supporter" className="bg-gray-950 text-blue-300">🔵 Supporter</option>
                <option value="coach" className="bg-gray-950 text-cyan-300">🧢 Coach</option>
              </select>
              {subs.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeSub(i)}
                  className="px-2 py-1 rounded bg-rose-950/40 border border-rose-500/30 text-rose-300 hover:bg-rose-900/60 text-xs font-bold shrink-0 transition-colors"
                  aria-label="Remove substitute"
                  title="Remove"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Submit Action Button & Status Bar */}
      <div className="pt-3 border-t border-gray-800 flex flex-col sm:flex-row items-center gap-3">
        <button
          type="submit"
          disabled={isSaving}
          className="group inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 active:translate-y-0 text-white font-bold text-sm px-6 py-2.5 rounded-full shadow-md shadow-emerald-600/20 hover:-translate-y-0.5 transition-all duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed w-full sm:w-auto"
        >
          {isSaving ? (
            <>
              <svg className="animate-spin h-4 w-4 text-white shrink-0" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <span>Saving...</span>
            </>
          ) : (
            <span>Save availability</span>
          )}
        </button>

        {status && (
          <div
            role="status"
            aria-live="polite"
            className={`text-xs sm:text-sm font-semibold ${
              status.includes("Failed") ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {status}
          </div>
        )}
      </div>

      <AvailabilityPushModal
        isOpen={showPushModal}
        onClose={() => {
          setShowPushModal(false);
          window.location.href = "/fixtures#next-game";
        }}
      />
    </form>
  );
}