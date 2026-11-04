"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import Image from "next/image";
import { Roboto_Slab, Montserrat } from "next/font/google";
import Menu from "@/components/Menu";
import Footer from "@/components/Footer";
import DatabaseUnavailableNotice from "@/components/DatabaseUnavailableNotice";

const robotoSlab = Roboto_Slab({ subsets: ["latin"], weight: ["700", "800", "900"] });
const montserrat = Montserrat({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });

export type DBPlayerWithStats = {
  player_id: string;
  number?: string | null;
  name: string;
  nickname?: string | null;
  role?: string | null;
  photo?: string | null;
  match_played?: number | string | null;
  goals?: number | string | null;
  assists?: number | string | null;
  clean_sheets?: number | string | null;
  goals_involvement?: number | string | null;
  average_goals_per_match?: number | string | null;
  average_goals_conceded_per_match?: number | string | null;
  fcmierda_man_of_the_match_awards?: number | string | null;
  biography_main?: string | null;
  biography_detail?: string | null;
  main_player?: boolean | null;
};

const CATEGORIES = [
  { key: "All", label: "Squad (All)", matcher: () => true },
  {
    key: "Goalkeepers",
    label: "Goalkeepers",
    matcher: (r?: string) =>
      !!r &&
      (r.toLowerCase().includes("goalkeeper") ||
        r.toLowerCase().includes("keeper") ||
        /\bgk\b/.test(r.toLowerCase())),
  },
  {
    key: "Defenders",
    label: "Defenders",
    matcher: (r?: string) =>
      !!r &&
      (r.toLowerCase().includes("defend") ||
        r.toLowerCase().includes("verdedig") ||
        /\b(df|cb|lb|rb)\b/.test(r.toLowerCase())),
  },
  {
    key: "Midfielders",
    label: "Midfielders",
    matcher: (r?: string) =>
      !!r &&
      (r.toLowerCase().includes("midfield") ||
        r.toLowerCase().includes("middenveld") ||
        /\b(cm|cdm|cam|dm|am)\b/.test(r.toLowerCase())),
  },
  {
    key: "Attackers",
    label: "Attackers",
    matcher: (r?: string) =>
      !!r &&
      (r.toLowerCase().includes("striker") ||
        r.toLowerCase().includes("forward") ||
        r.toLowerCase().includes("attack") ||
        r.toLowerCase().includes("aanval") ||
        r.toLowerCase().includes("spits") ||
        /\bfw\b/.test(r.toLowerCase())),
  },
];

const initials = (name?: string) => {
  const clean = (name || "").replace(/[^\p{L}\p{N}\s]/gu, "").trim();
  if (!clean) return "FC";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

const roleRank = (r?: string) => {
  const s = (r || "").toLowerCase();
  if (s.includes("coach")) return 0;
  if (s.includes("goalkeeper") || s.includes("keeper") || /\bgk\b/.test(s)) return 1;
  if (s.includes("defend") || s.includes("verdedig") || /\b(df|cb|lb|rb)\b/.test(s)) return 2;
  if (s.includes("midfield") || s.includes("middenveld") || /\b(cm|cdm|cam|dm|am)\b/.test(s)) return 3;
  if (
    s.includes("forward") ||
    s.includes("attack") ||
    s.includes("striker") ||
    s.includes("spits") ||
    s.includes("aanval") ||
    /\bfw\b/.test(s)
  )
    return 4;
  return 5;
};

const formatRole = (role?: string | null): string => {
  const r = (role || "").trim();
  if (!r) return "Squad Player";
  const s = r.toLowerCase();
  if (s.includes("coach")) return "Head Coach";
  if (s.includes("goalkeeper") || s.includes("keeper") || /\bgk\b/.test(s)) return "Goalkeeper";
  if (s.includes("defend") || s.includes("verdedig") || /\b(df|cb|lb|rb)\b/.test(s)) return "Defender";
  if (s.includes("midfield") || s.includes("middenveld") || /\b(cm|cdm|cam|dm|am)\b/.test(s)) return "Midfielder";
  if (
    s.includes("forward") ||
    s.includes("attack") ||
    s.includes("striker") ||
    s.includes("spits") ||
    s.includes("aanval") ||
    /\bfw\b/.test(s)
  )
    return "Attacker";
  return r;
};

const getRoleIcon = (role?: string | null): string => {
  const s = (role || "").toLowerCase();
  if (s.includes("coach")) return "📋";
  if (s.includes("goalkeeper") || s.includes("keeper") || /\bgk\b/.test(s)) return "🧤";
  if (s.includes("defend") || s.includes("verdedig") || /\b(df|cb|lb|rb)\b/.test(s)) return "🛡️";
  if (s.includes("midfield") || s.includes("middenveld") || /\b(cm|cdm|cam|dm|am)\b/.test(s)) return "⚙️";
  if (
    s.includes("forward") ||
    s.includes("attack") ||
    s.includes("striker") ||
    s.includes("spits") ||
    s.includes("aanval") ||
    /\bfw\b/.test(s)
  )
    return "⚡";
  return "⚽";
};

const hasPhoto = (p: { photo?: string | null }) => !!(p.photo && p.photo.trim().length);

const toNum = (n?: string | null) => {
  if (!n) return NaN;
  const digits = n.replace(/[^\d]/g, "");
  return digits ? Number(digits) : NaN;
};

const displayNumber = (n?: string | null) => {
  const s = (n ?? "").trim();
  if (!s || s === "null" || s === "undefined" || s === "?") return "-";
  return s.startsWith("#") ? s : `#${s}`;
};

const compareDbPlayers = (a: DBPlayerWithStats, b: DBPlayerWithStats) => {
  const ap = hasPhoto(a),
    bp = hasPhoto(b);
  if (ap !== bp) return ap ? -1 : 1;

  const ar = roleRank(a.role || undefined),
    br = roleRank(b.role || undefined);
  if (ar !== br) return ar - br;

  const na = toNum(a.number || undefined),
    nb = toNum(b.number || undefined);
  const aHasNum = !Number.isNaN(na),
    bHasNum = !Number.isNaN(nb);
  if (aHasNum && bHasNum && na !== nb) return na - nb;
  if (aHasNum !== bHasNum) return aHasNum ? -1 : 1;

  return (a.name || "").localeCompare(b.name || "");
};

const SQUAD_CACHE_KEY = "fcmierda_main_squad_v5";

interface TeamClientProps {
  initialPlayers?: DBPlayerWithStats[];
  initialDbError?: string | null;
}

export default function TeamClient({ initialPlayers = [], initialDbError = null }: TeamClientProps) {
  const [dbPlayers, setDbPlayers] = useState<DBPlayerWithStats[]>(initialPlayers);
  const [dbError, setDbError] = useState<string | null>(initialDbError);
  const [dbLoading, setDbLoading] = useState<boolean>(initialPlayers.length === 0);

  // 1. Instant cache hydration fallback if server returned empty (e.g. cold start)
  useEffect(() => {
    if (initialPlayers.length > 0) {
      try {
        sessionStorage.setItem(SQUAD_CACHE_KEY, JSON.stringify(initialPlayers));
      } catch {
        // ignore
      }
      return;
    }

    try {
      const cached = sessionStorage.getItem(SQUAD_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const onlyMain = parsed.filter(
            (p: DBPlayerWithStats) => p.main_player === true && p.name && p.name.trim().length > 0
          );
          if (onlyMain.length > 0) {
            setDbPlayers(onlyMain);
            setDbLoading(false);
          }
        }
      }
    } catch {
      // ignore
    }
  }, [initialPlayers]);

  // 2. Background fresh fetch if initialPlayers was not provided
  useEffect(() => {
    if (initialPlayers.length > 0) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/main-players");
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error((errJson as { error?: string })?.error || `HTTP ${res.status}`);
        }
        const { data } = (await res.json()) as { data: DBPlayerWithStats[] };
        if (!cancelled) {
          const filtered = (data || []).filter(
            (p) =>
              p.main_player === true &&
              p.name &&
              p.name.trim().length > 0 &&
              !p.name.toLowerCase().startsWith("invaller") &&
              !p.name.toLowerCase().startsWith("own")
          );
          setDbPlayers(filtered);
          setDbError(null);
          try {
            sessionStorage.setItem(SQUAD_CACHE_KEY, JSON.stringify(filtered));
          } catch {
            // ignore
          }
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Failed to load";
        console.error("Failed to load main players", e);
        if (!cancelled && dbPlayers.length === 0) setDbError(msg);
      } finally {
        if (!cancelled) setDbLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialPlayers, dbPlayers.length]);

  const [dbQuery, setDbQuery] = useState("");
  const [dbRoleFilter, setDbRoleFilter] = useState<string>("All");
  const [selectedDbId, setSelectedDbId] = useState<string | null>(null);
  const dbBioRef = useRef<HTMLDivElement | null>(null);
  const INITIAL_VISIBLE = 10;
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const listRef = useRef<HTMLUListElement | null>(null);
  const sentinelRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE);
  }, [dbQuery, dbRoleFilter]);

  // Read the playerId from URL params if navigating from Results or Statistics
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const pid = params.get("playerId");
      if (pid) {
        setSelectedDbId(pid);
      }
    }
  }, []);

  // Auto-scroll to bio when a specific player is requested via URL
  useEffect(() => {
    if (dbPlayers.length > 0 && selectedDbId) {
      const params = new URLSearchParams(window.location.search);
      const pid = params.get("playerId");
      if (pid === selectedDbId) {
        setTimeout(() => {
          dbBioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 200);
      }
    }
  }, [dbPlayers, selectedDbId]);

  const dbCountsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of CATEGORIES) {
      map.set(cat.key, dbPlayers.filter((p) => cat.matcher(p.role || undefined)).length);
    }
    return map;
  }, [dbPlayers]);

  const dbFiltered = useMemo(() => {
    const roleCat = CATEGORIES.find((c) => c.key === dbRoleFilter) ?? CATEGORIES[0];
    const items = dbPlayers.filter((p) => {
      if (!roleCat.matcher(p.role || undefined)) return false;
      const q = dbQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (p.number || "").toLowerCase().includes(q) ||
        (p.role || "").toLowerCase().includes(q) ||
        (p.nickname || "").toLowerCase().includes(q)
      );
    });
    return items.sort(compareDbPlayers);
  }, [dbPlayers, dbQuery, dbRoleFilter]);

  // Keep selected player visible in infinite scroll list
  useEffect(() => {
    if (selectedDbId) {
      const idx = dbFiltered.findIndex((p) => String(p.player_id) === String(selectedDbId));
      if (idx >= 0 && idx >= visibleCount) {
        setVisibleCount(idx + 3);
      }
    }
  }, [selectedDbId, dbFiltered, visibleCount]);

  // Infinite scroll observer: reveal more players on scroll
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((prev) => {
            if (prev < dbFiltered.length) {
              return Math.min(prev + 6, dbFiltered.length);
            }
            return prev;
          });
        }
      },
      {
        root: listRef.current,
        rootMargin: "100px",
        threshold: 0.1,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [dbFiltered.length, visibleCount]);

  const handleScroll = (e: React.UIEvent<HTMLUListElement>) => {
    const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
    if (scrollHeight - scrollTop <= clientHeight + 80) {
      setVisibleCount((prev) => Math.min(prev + 6, dbFiltered.length));
    }
  };

  const activeId = selectedDbId ?? (dbFiltered[0]?.player_id ? String(dbFiltered[0].player_id) : null);

  const selectedDb = useMemo(() => {
    if (!activeId) return null;
    return dbPlayers.find((p) => String(p.player_id) === String(activeId)) ?? null;
  }, [activeId, dbPlayers]);

  // Max matches played across squad for attendance percentage calculation
  const maxTeamMatches = useMemo(() => {
    if (dbPlayers.length === 0) return 1;
    const max = Math.max(
      ...dbPlayers.map((p) => {
        const v = Number(p.match_played);
        return isNaN(v) ? 0 : v;
      })
    );
    return Math.max(max, 1);
  }, [dbPlayers]);

  function handleDbSelect(id: string) {
    setSelectedDbId(id);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setTimeout(() => {
        dbBioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  }

  const fmtInt = (n: number | string | null | undefined) => {
    const v = typeof n === "number" ? n : n == null ? 0 : Number(n);
    return String(isNaN(v) ? 0 : Math.round(v));
  };
  const fmtAvg = (n: number | string | null | undefined) => {
    const v = typeof n === "number" ? n : n == null ? 0 : Number(n);
    const safe = isNaN(v) ? 0 : v;
    return safe.toFixed(2);
  };

  return (
    <div className="relative min-h-screen flex flex-col items-center w-full bg-zinc-950 text-white overflow-x-hidden">
      <Menu />

      <main className="w-full flex flex-col items-center pt-24 sm:pt-32 pb-16 sm:pb-24 px-3 sm:px-6 max-w-7xl mx-auto">
        {/* Header Hero matching Squadbase aesthetic */}
        <header className="w-full text-center mb-8 sm:mb-12 flex flex-col items-center">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold tracking-widest uppercase mb-4 shadow-[0_0_15px_rgba(16,185,129,0.15)]">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Squad &amp; Player Profiles
          </div>

          {/* Main Title */}
          <h1
            className={`text-3xl sm:text-5xl md:text-6xl font-black tracking-tight text-white uppercase drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)] ${robotoSlab.className}`}
          >
            Player{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-500">
              Profiles
            </span>
          </h1>

          {/* Subtitle */}
          <p
            className={`mt-3 text-sm sm:text-base md:text-lg text-zinc-300 max-w-2xl mx-auto leading-relaxed font-medium ${montserrat.className}`}
          >
            Discover the official squad of FC Mierda. Explore player statistics, squad numbers, call signs, and
            individual profiles.
          </p>

          {/* Active Members Metric Pill */}
          <div className="mt-4 inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-zinc-900/90 border border-white/10 text-xs font-semibold text-zinc-300 shadow-lg">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>
              Active Squad Members:{" "}
              <strong className="text-white font-mono font-bold">{dbPlayers.length}</strong> registered
            </span>
          </div>
        </header>

        {/* Squadbase Pill Filter & Search Bar */}
        <section aria-label="Squad filters and search bar" className="w-full mb-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-md p-3.5 sm:p-4 shadow-xl">
            {/* Position Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter by position">
              {CATEGORIES.map((cat) => {
                const active = cat.key === dbRoleFilter;
                const count = dbCountsByCategory.get(cat.key) ?? 0;
                return (
                  <button
                    key={cat.key}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDbRoleFilter(cat.key)}
                    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                      active
                        ? "bg-emerald-500 text-zinc-950 shadow-lg shadow-emerald-500/25 border border-emerald-400"
                        : "bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700 hover:text-white border border-white/10"
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                        active ? "bg-zinc-950 text-emerald-400 font-bold" : "bg-black/40 text-zinc-400"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search Input Bar */}
            <div className="flex items-center gap-2.5 w-full lg:w-72 shrink-0">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 text-xs pointer-events-none">
                  🔍
                </span>
                <input
                  type="search"
                  aria-label="Search player or call sign"
                  placeholder="Search by name, call sign or #"
                  value={dbQuery}
                  onChange={(e) => setDbQuery(e.target.value)}
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl pl-8 pr-8 py-2 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                />
                {dbQuery && (
                  <button
                    onClick={() => setDbQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs p-1"
                    aria-label="Clear search query"
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="text-xs font-mono font-bold text-zinc-400 bg-zinc-950 px-2.5 py-2 rounded-xl border border-white/10 shrink-0">
                {dbFiltered.length}/{dbPlayers.length}
              </div>
            </div>
          </div>
        </section>

        {/* Notice on Database Availability */}
        {dbError && (
          <div className="w-full mb-6">
            <DatabaseUnavailableNotice
              title="Squad Data Offline"
              description="Player profiles and season statistics cannot be retrieved right now because database protections are active."
              compact={true}
            />
          </div>
        )}

        {/* Two-Column Interactive Layout matching Squadbase */}
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Scrollable Player Directory List (lg:col-span-5) */}
          <aside className="lg:col-span-5 w-full">
            <section
              aria-label="Squad directory list"
              className="rounded-3xl border border-white/10 bg-zinc-900/60 backdrop-blur-md p-3.5 sm:p-4 shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-xs font-black uppercase tracking-wider text-zinc-300">Squad Directory</span>
                </div>
                <span className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-950/70 px-2 py-0.5 rounded-full border border-emerald-500/30">
                  {dbFiltered.length} players
                </span>
              </div>

              {dbLoading && (
                <div className="text-xs text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 rounded-xl p-2.5 mb-2.5 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Loading squad members…
                </div>
              )}

              {/* Scrollable Player List - Sleek & Compact */}
              <ul
                ref={listRef}
                onScroll={handleScroll}
                className="space-y-1.5 max-h-[620px] sm:max-h-[660px] overflow-y-auto custom-scrollbar pr-1"
              >
                {dbFiltered.slice(0, visibleCount).map((p) => {
                  const active = String(p.player_id) === String(selectedDbId ?? dbFiltered[0]?.player_id);
                  const goalsNum = Number(p.goals) || 0;
                  const assistsNum = Number(p.assists) || 0;
                  const cleanSheetsNum = Number(p.clean_sheets) || 0;
                  const isGk =
                    (p.role || "").toLowerCase().includes("keeper") ||
                    (p.role || "").toLowerCase().includes("goalkeeper");

                  return (
                    <li key={p.player_id}>
                      <button
                        type="button"
                        onClick={() => handleDbSelect(p.player_id)}
                        aria-selected={active}
                        className={`w-full text-left flex items-center justify-between gap-2.5 py-2 px-2.5 sm:py-2.5 sm:px-3 rounded-xl border transition-all cursor-pointer ${
                          active
                            ? "border-emerald-500/70 bg-emerald-500/15 shadow-md shadow-emerald-950/40 ring-1 ring-emerald-500/30"
                            : "border-white/5 bg-zinc-950/50 hover:border-white/15 hover:bg-zinc-800/60"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {/* Player Avatar */}
                          <div className="relative shrink-0">
                            {hasPhoto(p) && p.photo ? (
                              <div className="w-9 h-9 sm:w-10 sm:h-10 relative rounded-lg overflow-hidden border border-emerald-500/30 shadow bg-zinc-950">
                                <Image
                                  src={p.photo}
                                  alt={p.name}
                                  fill
                                  unoptimized
                                  loading="lazy"
                                  className="object-cover"
                                  style={{ objectPosition: "center 38%" }}
                                />
                              </div>
                            ) : (
                              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-gradient-to-br from-zinc-800 to-zinc-950 border border-emerald-500/30 flex items-center justify-center text-xs font-black font-mono text-emerald-400 shadow">
                                {initials(p.name)}
                              </div>
                            )}
                            <span className="absolute -bottom-1 -right-1 text-[9px] bg-zinc-950/95 rounded-full px-1 border border-white/10 shadow-sm leading-tight">
                              {getRoleIcon(p.role)}
                            </span>
                          </div>

                          {/* Name & Role */}
                          <div className="min-w-0 flex-1 leading-snug">
                            <div className="font-bold text-xs sm:text-sm text-white truncate">{p.name}</div>
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate">
                              <span className="truncate">{formatRole(p.role)}</span>
                              {p.nickname && (
                                <span className="text-amber-300 font-normal italic truncate">
                                  • &ldquo;{p.nickname}&rdquo;
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right: Quick Stats Pill & Squad Number */}
                        <div className="flex items-center gap-2 shrink-0">
                          {isGk && cleanSheetsNum > 0 ? (
                            <span
                              className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono font-bold text-zinc-300 bg-zinc-800/80 px-1.5 py-0.5 rounded-md border border-white/5"
                              title={`${cleanSheetsNum} Clean Sheets`}
                            >
                              🧤 {cleanSheetsNum}
                            </span>
                          ) : (
                            <>
                              {goalsNum > 0 && (
                                <span
                                  className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-950/60 px-1.5 py-0.5 rounded-md border border-emerald-500/20"
                                  title={`${goalsNum} Goals`}
                                >
                                  ⚽ {goalsNum}
                                </span>
                              )}
                              {assistsNum > 0 && (
                                <span
                                  className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-zinc-300 bg-zinc-800/80 px-1.5 py-0.5 rounded-md border border-white/5"
                                  title={`${assistsNum} Assists`}
                                >
                                  👟 {assistsNum}
                                </span>
                              )}
                            </>
                          )}

                          {/* Jersey Number */}
                          <span className="w-8 sm:w-9 text-right font-black font-mono text-xs sm:text-sm text-emerald-400">
                            {displayNumber(p.number)}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}

                {/* Infinite scroll sentinel & button */}
                {visibleCount < dbFiltered.length && (
                  <li ref={sentinelRef} className="pt-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => Math.min(prev + 8, dbFiltered.length))}
                      className="w-full py-2 px-3 text-xs font-semibold text-emerald-400 bg-emerald-950/50 hover:bg-emerald-900/50 border border-emerald-800/50 rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <span>Load more players ({dbFiltered.length - visibleCount} remaining)</span>
                      <span className="text-xs font-bold animate-bounce">↓</span>
                    </button>
                  </li>
                )}

                {dbFiltered.length === 0 && !dbLoading && (
                  <li className="p-6 text-center text-xs sm:text-sm text-zinc-400">
                    No squad members found matching this filter or search query.
                  </li>
                )}
              </ul>
            </section>
          </aside>

          {/* Right Column: Player Bio & Season Stats Showcase (lg:col-span-7) */}
          <section className="lg:col-span-7 w-full">
            <article
              id="player-bio"
              ref={dbBioRef}
              className="relative rounded-3xl border border-white/10 bg-zinc-900/85 backdrop-blur-xl p-5 sm:p-7 shadow-2xl overflow-hidden scroll-mt-28"
            >
              {/* Kit Stripe Accent on top edge */}
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400" />

              {selectedDb ? (
                <div className="relative z-10">
                  {/* Faint Squad Number Watermark */}
                  <div
                    aria-hidden="true"
                    className="absolute -top-6 -right-2 text-8xl sm:text-9xl font-black font-mono text-white/[0.035] select-none pointer-events-none"
                  >
                    {displayNumber(selectedDb.number)}
                  </div>

                  {/* Header: Photo, Identity, Position & Badges */}
                  <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-center sm:items-start pb-5 mb-5 border-b border-white/10">
                    {/* Player Photo or Portrait Fallback */}
                    <div className="shrink-0 relative flex items-center justify-center">
                      {hasPhoto(selectedDb) && selectedDb.photo ? (
                        <div className="relative w-44 h-56 sm:w-48 sm:h-64 rounded-2xl overflow-hidden border-2 border-emerald-500/40 shadow-2xl bg-zinc-950 ring-1 ring-emerald-500/25">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={selectedDb.photo}
                            alt={selectedDb.name}
                            className="w-full h-full object-cover block"
                          />
                        </div>
                      ) : (
                        <div className="w-44 h-56 sm:w-48 sm:h-64 rounded-2xl bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 border-2 border-emerald-500/40 flex flex-col items-center justify-center text-5xl sm:text-6xl font-black font-mono text-emerald-300 shadow-2xl ring-1 ring-emerald-500/25">
                          <span>{initials(selectedDb.name)}</span>
                          <span className="text-xs uppercase tracking-widest text-zinc-400 mt-3 font-sans font-bold">
                            FC Mierda
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Identity Details */}
                    <div className="flex-1 text-center sm:text-left min-w-0 w-full flex flex-col justify-between self-stretch">
                      <div>
                        {/* Badges Row */}
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-2">
                          {/* Position Badge */}
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-bold text-xs uppercase tracking-wide shadow-sm">
                            <span>{getRoleIcon(selectedDb.role)}</span>
                            <span>{formatRole(selectedDb.role)}</span>
                          </span>

                          {/* Attendance Rate Badge */}
                          {(() => {
                            const played = Number(selectedDb.match_played) || 0;
                            const attendanceRate = Math.min(100, Math.round((played / maxTeamMatches) * 100));
                            return (
                              <span
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-800/90 border border-white/10 text-zinc-300 font-semibold text-xs shadow-sm"
                                title={`${played} of ~${maxTeamMatches} matches played`}
                              >
                                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                                <span>Attendance: {attendanceRate}%</span>
                              </span>
                            );
                          })()}

                          {/* MOTM Badge if applicable */}
                          {Number(selectedDb.fcmierda_man_of_the_match_awards) > 0 && (
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold text-xs shadow-sm">
                              <span>🏆</span>
                              <span>{selectedDb.fcmierda_man_of_the_match_awards}x MOTM</span>
                            </span>
                          )}
                        </div>

                        {/* Player Name & Number */}
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mt-1">
                          <div>
                            <h2
                              className={`text-2xl sm:text-3xl md:text-4xl font-black text-white tracking-tight uppercase ${robotoSlab.className}`}
                            >
                              {selectedDb.name}
                            </h2>

                            {selectedDb.nickname && (
                              <div className="text-base sm:text-lg text-amber-300 font-semibold mt-1 flex items-center justify-center sm:justify-start gap-1.5">
                                <span className="text-zinc-400 font-normal text-xs sm:text-sm">Call sign:</span>
                                <span>&ldquo;{selectedDb.nickname}&rdquo;</span>
                              </div>
                            )}
                          </div>

                          <div className="shrink-0 self-center sm:self-start mt-1 sm:mt-0">
                            <span className="text-4xl sm:text-5xl font-black font-mono text-emerald-400 drop-shadow-[0_2px_12px_rgba(16,185,129,0.35)]">
                              {displayNumber(selectedDb.number)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Squadbase-style Quote / Characteristic Box */}
                      {selectedDb.biography_main ? (
                        <div className="mt-4 p-3 sm:p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/20">
                          <div className="flex items-center gap-2 mb-1 text-emerald-400 text-xs font-bold uppercase tracking-wider">
                            <span>💬</span>
                            <span>Player Profile &amp; Characteristics</span>
                          </div>
                          <blockquote className="text-zinc-200 text-xs sm:text-sm italic leading-relaxed pl-2.5 border-l-2 border-emerald-400/60 font-medium">
                            &ldquo;{selectedDb.biography_main}&rdquo;
                          </blockquote>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Season Statistics Grid */}
                  {(() => {
                    const role = (selectedDb.role || "").toLowerCase();
                    const isCoach = role.includes("coach");
                    if (isCoach) return null;

                    const StatTile = ({
                      label,
                      value,
                      icon,
                    }: {
                      label: string;
                      value: string | number;
                      icon: string;
                    }) => (
                      <div className="bg-zinc-950/70 border border-white/5 rounded-2xl p-2.5 sm:p-3 flex flex-col items-center justify-center text-center shadow-inner hover:border-emerald-500/40 hover:bg-zinc-900/80 transition-all">
                        <div className="flex items-center gap-1.5 mb-1 text-zinc-400 text-xs">
                          <span>{icon}</span>
                          <span className="text-[11px] font-bold uppercase tracking-wider">{label}</span>
                        </div>
                        <div className="text-lg sm:text-2xl font-black font-mono text-emerald-300 leading-tight tabular-nums">
                          {value}
                        </div>
                      </div>
                    );

                    const tiles = [
                      { label: "Matches", value: fmtInt(selectedDb.match_played), icon: "🏟️" },
                      { label: "Goals", value: fmtInt(selectedDb.goals), icon: "⚽" },
                      { label: "Assists", value: fmtInt(selectedDb.assists), icon: "👟" },
                      { label: "Involvement", value: fmtInt(selectedDb.goals_involvement), icon: "🎯" },
                      { label: "Clean Sheets", value: fmtInt(selectedDb.clean_sheets), icon: "🧤" },
                      { label: "MOTM Awards", value: fmtInt(selectedDb.fcmierda_man_of_the_match_awards), icon: "🏆" },
                      { label: "Avg Goals p/m", value: fmtAvg(selectedDb.average_goals_per_match), icon: "📈" },
                      {
                        label: "Avg Conceded p/m",
                        value: fmtAvg(selectedDb.average_goals_conceded_per_match),
                        icon: "🛡️",
                      },
                    ];

                    return (
                      <div className="mb-4">
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm">📊</span>
                            <h3
                              className={`text-xs uppercase tracking-wider text-emerald-400 font-bold ${robotoSlab.className}`}
                            >
                              Season Statistics
                            </h3>
                          </div>
                          <span className="text-[11px] font-mono text-zinc-400">2025/2026 Season</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
                          {tiles.map((t, i) => (
                            <StatTile key={i} label={t.label} value={t.value} icon={t.icon} />
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Full Player Biography (if present) */}
                  {selectedDb.biography_detail ? (
                    <div className="mt-5 pt-4 border-t border-white/10">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-sm">📖</span>
                        <h3
                          className={`text-xs uppercase tracking-wider text-emerald-400 font-bold ${robotoSlab.className}`}
                        >
                          Full Biography &amp; Background
                        </h3>
                      </div>
                      <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed pl-3.5 pr-2 border-l-2 border-emerald-500/50 max-h-52 sm:max-h-64 overflow-y-auto custom-scrollbar font-normal">
                        {selectedDb.biography_detail}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : dbError && dbPlayers.length === 0 ? (
                <div className="py-12">
                  <DatabaseUnavailableNotice
                    title="Squad Profiles Temporarily Offline"
                    description="Player profiles, biographies, and season statistics cannot be loaded because database protections are currently active."
                  />
                </div>
              ) : (
                <div className="py-24 text-center text-zinc-400 text-sm">
                  Select a squad member from the directory to view their complete profile.
                </div>
              )}
            </article>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
