"use client";
import { useState, useEffect } from "react";
import { robotoSlab, montserrat } from "@/lib/fonts";
import Menu from "@/components/Menu";
import Footer from "@/components/Footer";
import SubscriberStatsBadge from "@/components/SubscriberStatsBadge";
import { useRouter } from "next/navigation";
import DatabaseUnavailableNotice from "@/components/DatabaseUnavailableNotice";
import ScorelinePicker from "@/components/ScorelinePicker";
import CmsMotmAuditPanel from "@/components/CmsMotmAuditPanel";
import type { DeadlinePreset } from "@/lib/motm-voting";


function safeArray(val: unknown): string[] {
  if (Array.isArray(val)) return val;
  if (typeof val === "string" && val.trim().startsWith("[")) {
    try {
      const arr = JSON.parse(val);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }
  return [];
}

type GoalScorer = { id?: number; scorer: string; assist: string; goalNumber: string };
type MatchResult = {
  id: number;
  date: string;
  opponent: string;
  location: string;
  competition: string;
  attendance: string[] | string;
  support_coach: string[] | string;
  goals_fcmierda?: number;
  goalsFCMierda?: number;
  goals_opponent?: number;
  goalsOpponent?: number;
  gameResult?: string;
  game_result?: string;
  goal_scorers: GoalScorer[];
  lastEdited?: string;
  lastedited?: string;
  youtube?: string;
  fcmierda_man_of_the_match?: string;
  fcmierdaManOfTheMatch?: string;
  match_summary?: string;
  matchSummary?: string;
  motm_voting_enabled?: boolean;
  motm_voting_open?: boolean;
  motm_voting_ends_at?: string | null;
  motm_admin_override?: boolean;
  motm_announced_at?: string | null;
};

// Helper to format date into "30 August"
function formatDayMonth(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", { day: "numeric", month: "long" });
    }
  }
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    return d.toLocaleDateString("en-US", { day: "numeric", month: "long" });
  }
  return dateStr;
}

const DEFAULT_SQUAD_NAMES = [
  "Alon", "Victor", "Rico", "Kevin", "Pim S🥸", "Mitchell", "Mart", "Niek",
  "Jordy", "Lennert", "Ka", "Sven", "Pim", "Bouwhuis", "Daan", "Sud",
  "Frank", "Boudewijn", "Hans", "Tim", "Jochem", "Sami", "Flavio"
];

export default function PostMatchResultPage() {
  const router = useRouter();

  // State for last match info
  const [lastMatch, setLastMatch] = useState({
    date: "",
    opponent: "",
    location: "",
    competition: "",
    attendance: [] as string[],
    supportCoach: [] as string[],
  });

  const [dbError, setDbError] = useState(false);

  // State for match result form
  const [goalsFCMierda, setGoalsFCMierda] = useState(0);
  const [goalsOpponent, setGoalsOpponent] = useState(0);
  const [gameResult, setGameResult] = useState(""); // NEW FIELD
  const [fcmierdaManOfTheMatch, setFcmierdaManOfTheMatch] = useState("");
  const [motmVotingEnabled, setMotmVotingEnabled] = useState(true);
  const [motmDeadlinePreset, setMotmDeadlinePreset] = useState<DeadlinePreset>("next_day_12");
  const [motmCustomEndsAt, setMotmCustomEndsAt] = useState("");
  const [motmPinCode, setMotmPinCode] = useState("2017");
  const [pinSaving, setPinSaving] = useState(false);
  const [pinStatusMsg, setPinStatusMsg] = useState("");
  const [matchSummary, setMatchSummary] = useState("");
  const [notifyUsers, setNotifyUsers] = useState(true);
  const [customNotificationText, setCustomNotificationText] = useState("");
  const [resetNextGameToTbd, setResetNextGameToTbd] = useState(true);
  const [goalScorers, setGoalScorers] = useState<
    { scorer: string; assist: string; goalNumber: string }[]
  >([{ scorer: "", assist: "", goalNumber: "" }]);
  const [status, setStatus] = useState("");

  // New state for all match results and selected match
  const [allResults, setAllResults] = useState<MatchResult[]>([]);
  const [selectedResult, setSelectedResult] = useState<MatchResult | null>(null);

  // Match archive pagination state (limit to 5 initially)
  const [archiveVisibleCount, setArchiveVisibleCount] = useState<number>(5);

  const scrollToMatchEditor = () => {
    const attemptScroll = (count = 0) => {
      const el = document.getElementById("selected-match-editor");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (count < 6) {
        setTimeout(() => attemptScroll(count + 1), 60);
      }
    };
    setTimeout(() => attemptScroll(0), 40);
  };

  const handleArchiveScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 60) {
      setArchiveVisibleCount((prev) => {
        if (prev < allResults.length) {
          return Math.min(prev + 5, allResults.length);
        }
        return prev;
      });
    }
  };

  // Edit mode state
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState<MatchResult | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [editNotifyUsers, setEditNotifyUsers] = useState(false);
  const [editCustomNotificationText, setEditCustomNotificationText] = useState("");

  // attendance add-field state
  const [newAttendanceName, setNewAttendanceName] = useState("");

  // Registered squad players list & attendance editing state
  const [knownPlayers, setKnownPlayers] = useState<string[]>(DEFAULT_SQUAD_NAMES);
  const [newAttendeeName, setNewAttendeeName] = useState("");
  const [attendeeError, setAttendeeError] = useState("");
  const [newSupporterName, setNewSupporterName] = useState("");
  const [editNewSupporterName, setEditNewSupporterName] = useState("");

  // Load persistent 4-digit MOTM PIN from database
  useEffect(() => {
    let isMounted = true;
    fetch("/api/motm/admin", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.pinCode) {
          setMotmPinCode(String(data.pinCode));
        }
      })
      .catch(() => { });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSavePinOnly = async () => {
    const clean = motmPinCode.trim();
    if (!/^\d{4}$/.test(clean)) {
      setPinStatusMsg("PIN code must be exactly 4 digits.");
      return;
    }
    setPinSaving(true);
    setPinStatusMsg("");
    try {
      const res = await fetch("/api/motm/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_pin", pinCode: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPinStatusMsg(data.error || "Could not save PIN code.");
      } else {
        setMotmPinCode(data.pinCode || clean);
        setPinStatusMsg("✓ PIN saved (remains valid for future matches)");
      }
    } catch {
      setPinStatusMsg("Network error while saving PIN code.");
    } finally {
      setPinSaving(false);
    }
  };

  // Fetch registered players from database to enrich autocomplete suggestions
  useEffect(() => {
    let isMounted = true;
    fetch(`/api/main-players?_t=${Date.now()}`)
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted || !Array.isArray(data)) return;
        const fetched = data
          .map((p: any) => (p.name || p.player_name || "").replace(/^#\d+\s*/, "").trim())
          .filter(Boolean);
        if (fetched.length > 0) {
          setKnownPlayers((prev) => Array.from(new Set([...prev, ...fetched])));
        }
      })
      .catch(() => { });
    return () => { isMounted = false; };
  }, []);

  // Attendance handlers for new match result form
  const handleAddAttendee = (nameToAdd?: string) => {
    const target = (nameToAdd ?? newAttendeeName).trim();
    if (!target) return;
    if (lastMatch.attendance.some((a) => a.toLowerCase() === target.toLowerCase())) {
      setAttendeeError(`"${target}" is already in attendance.`);
      return;
    }
    setLastMatch((prev) => ({
      ...prev,
      attendance: [...prev.attendance, target],
    }));
    setNewAttendeeName("");
    setAttendeeError("");
  };

  const handleRemoveAttendee = (nameToRemove: string) => {
    setLastMatch((prev) => ({
      ...prev,
      attendance: prev.attendance.filter((a) => a !== nameToRemove),
    }));
    if (fcmierdaManOfTheMatch === nameToRemove) {
      setFcmierdaManOfTheMatch("");
    }
  };

  // Automatically derive match outcome from scoreline (win, draw, loss)
  useEffect(() => {
    if (goalsFCMierda > goalsOpponent) {
      setGameResult("win");
    } else if (goalsFCMierda === goalsOpponent) {
      setGameResult("draw");
    } else {
      setGameResult("loss");
    }
  }, [goalsFCMierda, goalsOpponent]);

  // Fetch last match info from next-game DB
  useEffect(() => {
    let isMounted = true;
    fetch(`/api/next-game?fresh=1`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data?.dbUnavailable) {
          setDbError(true);
        }
        // Separate present and supporter/coach (case-insensitive)
        const present = Object.entries(data.attendance || {})
          .filter(([_, st]) => String(st || "").trim().toLowerCase() === "present")
          .map(([name]) => name);
        const supportCoach = Object.entries(data.attendance || {})
          .filter(([_, st]) => {
            const v = String(st || "").trim().toLowerCase();
            return v === "supporter" || v === "coach" || v === "support/coach";
          })
          .map(([name]) => name);

        setLastMatch({
          date: data.date || "",
          opponent: data.opponent || "",
          location: data.location || "Alexandria 66 voetbalclub, Rotterdam",
          competition: data.competition || "",
          attendance: present,
          supportCoach: supportCoach,
        });
      })
      .catch((e) => {
        if (isMounted) setDbError(true);
        console.error(e);
      });
    return () => { isMounted = false; };
  }, []);

  const refreshAllResults = async (keepSelectedId?: number) => {
    try {
      const res = await fetch(`/api/match-result?all=true&_t=${Date.now()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (Array.isArray(data)) {
        setAllResults(data);
        const targetId = keepSelectedId ?? selectedResult?.id;
        if (targetId) {
          const found = data.find((r: MatchResult) => r.id === targetId);
          if (found) setSelectedResult(found);
        } else if (data.length > 0) {
          setSelectedResult(data[0]);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Fetch all match results from Neon on mount
  useEffect(() => {
    let isMounted = true;
    fetch(`/api/match-result?all=true&_t=${Date.now()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data?.dbUnavailable) {
          setDbError(true);
        } else if (Array.isArray(data)) {
          setAllResults(data || []);
          if (data && data.length > 0) setSelectedResult(data[0]);
        }
      })
      .catch((e) => {
        if (isMounted) setDbError(true);
        console.error(e);
      });
    return () => { isMounted = false; };
  }, []);

  // When selecting a result, reset edit mode and form and normalize arrays
  useEffect(() => {
    setEditMode(false);
    if (selectedResult) {
      setEditForm({
        ...selectedResult,
        attendance: safeArray(selectedResult.attendance),
        support_coach: safeArray(selectedResult.support_coach),
        goal_scorers: Array.isArray(selectedResult.goal_scorers) ? selectedResult.goal_scorers : [],
      });
    } else {
      setEditForm(null);
    }
    setEditStatus("");
    setNewAttendanceName("");
    setEditNotifyUsers(false);
    setEditCustomNotificationText("");
  }, [selectedResult]);

  // Attendance handlers for edit form
  function handleEditAttendanceChange(idx: number, value: string) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const arr = safeArray(prev.attendance);
      arr[idx] = value;
      return { ...prev, attendance: arr };
    });
  }
  function addEditAttendance(name?: string) {
    const target = (name ?? newAttendanceName).trim();
    if (!target) return;
    setEditForm((prev) => {
      if (!prev) return prev;
      const arr = safeArray(prev.attendance);
      if (arr.some((a) => a.toLowerCase() === target.toLowerCase())) return prev;
      return { ...prev, attendance: [...arr, target] };
    });
    setNewAttendanceName("");
  }
  function removeEditAttendance(idx: number) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const arr = safeArray(prev.attendance).filter((_, i) => i !== idx);
      return { ...prev, attendance: arr };
    });
  }

  const splitNames = (raw: string): string[] =>
    String(raw || "")
      .split(/[,;&]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleAddSupporter = (nameToAdd?: string) => {
    const names = splitNames(nameToAdd ?? newSupporterName);
    if (names.length === 0) return;
    setLastMatch((prev) => {
      const next = [...prev.supportCoach];
      for (const n of names) {
        if (!next.some((s) => s.toLowerCase() === n.toLowerCase())) {
          next.push(n);
        }
      }
      return { ...prev, supportCoach: next };
    });
    setNewSupporterName("");
  };

  const handleRemoveSupporter = (nameToRemove: string) => {
    setLastMatch((prev) => ({
      ...prev,
      supportCoach: prev.supportCoach.filter((s) => s !== nameToRemove),
    }));
  };

  function addEditSupporter(name?: string) {
    const names = splitNames(name ?? editNewSupporterName);
    if (names.length === 0) return;
    setEditForm((prev) => {
      if (!prev) return prev;
      const next = [...safeArray(prev.support_coach)];
      for (const n of names) {
        if (!next.some((s) => s.toLowerCase() === n.toLowerCase())) {
          next.push(n);
        }
      }
      return { ...prev, support_coach: next };
    });
    setEditNewSupporterName("");
  }

  function removeEditSupporter(idx: number) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const arr = safeArray(prev.support_coach).filter((_, i) => i !== idx);
      return { ...prev, support_coach: arr };
    });
  }

  // Filtered available known players (not yet marked present)
  const availableForLastMatch = knownPlayers.filter(
    (p) => !lastMatch.attendance.some((a) => a.toLowerCase() === p.toLowerCase())
  );
  const editAttendanceList = safeArray(editForm?.attendance);
  const availableForEditMatch = knownPlayers.filter(
    (p) => !editAttendanceList.some((a) => a.toLowerCase() === p.toLowerCase())
  );

  // Helper to extract opponent score from previous goal entry
  const getPreviousOpponentScore = (list: { goalNumber?: string }[], currentIndex: number): number => {
    for (let i = currentIndex - 1; i >= 0; i--) {
      const m = (list[i]?.goalNumber || "").match(/^\d+\s*[-:]\s*(\d+)/);
      if (m) {
        return parseInt(m[1], 10);
      }
    }
    return 0;
  };

  // Handle dynamic goal scorer fields
  const handleGoalScorerChange = (
    idx: number,
    field: "scorer" | "assist" | "goalNumber",
    value: string
  ) => {
    const updated = [...goalScorers];
    updated[idx][field] = value;

    // Auto-suggest scoreline based on goal index (idx + 1) when scorer is entered
    if (field === "scorer" && value.trim() !== "" && !updated[idx].goalNumber) {
      const prevOpp = getPreviousOpponentScore(updated, idx);
      const isScoreKnown = goalsFCMierda > 0 || goalsOpponent > 0;
      const safeOpp = isScoreKnown ? Math.min(prevOpp, goalsOpponent) : prevOpp;
      updated[idx].goalNumber = `${idx + 1}-${safeOpp}`;
    }

    setGoalScorers(updated);

    // Add new empty field if last is filled
    if (
      idx === goalScorers.length - 1 &&
      updated[idx].scorer.trim() !== ""
    ) {
      setGoalScorers([...updated, { scorer: "", assist: "", goalNumber: "" }]);
    }
  };

  // Remove goal scorer field
  const removeGoalScorer = (idx: number) => {
    setGoalScorers(goalScorers.filter((_, i) => i !== idx));
  };

  // Synchronize goal scorers rows with goalsFCMierda (flow: eindstand first)
  useEffect(() => {
    if (goalsFCMierda > 0) {
      setGoalScorers((prev) => {
        if (prev.length < goalsFCMierda) {
          const next = [...prev];
          while (next.length < goalsFCMierda) {
            next.push({ scorer: "", assist: "", goalNumber: "" });
          }
          return next;
        } else if (prev.length > goalsFCMierda) {
          // If trailing rows are completely empty, trim down to goalsFCMierda
          const trimmed = [...prev];
          while (
            trimmed.length > goalsFCMierda &&
            !trimmed[trimmed.length - 1].scorer.trim() &&
            !trimmed[trimmed.length - 1].assist.trim()
          ) {
            trimmed.pop();
          }
          return trimmed;
        }
        return prev;
      });
    }
  }, [goalsFCMierda]);

  // Handle form submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("Saving...");

    // Only record goal scorers if FC Mierda scored at least 1 goal
    const filteredGoalScorers = goalsFCMierda > 0 ? goalScorers.filter((g) => g.scorer.trim() !== "") : [];

    const now = new Date();
    const amsTime = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
    const hour = amsTime.getHours().toString().padStart(2, "0");
    const minute = amsTime.getMinutes().toString().padStart(2, "0");
    const day = amsTime.toLocaleString("en-US", { weekday: "short", timeZone: "Europe/Amsterdam" });
    const date = amsTime.getDate().toString().padStart(2, "0");
    const month = (amsTime.getMonth() + 1).toString().padStart(2, "0");
    const year = amsTime.getFullYear();
    const timestamp = `${hour}:${minute} ${day} ${date}-${month}-${year}`;

    // Auto-include any pending typed supporter/coach names (supports comma-separated names too)
    const pendingSuppNames = splitNames(newSupporterName);
    const finalSupportCoach = [...lastMatch.supportCoach];
    for (const n of pendingSuppNames) {
      if (!finalSupportCoach.some((s) => s.toLowerCase() === n.toLowerCase())) {
        finalSupportCoach.push(n);
      }
    }

    try {
      const res = await fetch("/api/match-result", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: lastMatch.date,
          opponent: lastMatch.opponent,
          location: lastMatch.location,
          competition: lastMatch.competition,
          attendance: lastMatch.attendance,
          supportCoach: finalSupportCoach,
          goalsFCMierda,
          goalsOpponent,
          gameResult,
          fcmierda_man_of_the_match: fcmierdaManOfTheMatch,
          fcmierdaManOfTheMatch,
          motmVotingEnabled,
          motmDeadlinePreset,
          motmCustomEndsAt: motmDeadlinePreset === "custom" ? motmCustomEndsAt : null,
          motmPinCode: /^\d{4}$/.test(motmPinCode.trim()) ? motmPinCode.trim() : undefined,
          goalScorers: filteredGoalScorers,
          match_summary: matchSummary,
          matchSummary,
          resetNextGameToTbd,
          timestamp
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatus(data.error ? `Error: ${data.error}` : `Error: ${res.status}`);
        return;
      }

      if (data.success === false) {
        setStatus(data.error ? `Error: ${data.error}` : "Failed to save match result");
        return;
      }

      if (resetNextGameToTbd) {
        try {
          sessionStorage.removeItem("fcmierda_upcoming_match_cache");
          sessionStorage.removeItem("fcmierda_nextgame_cache");
          sessionStorage.removeItem("fcmierda_attendance_cache");
          sessionStorage.removeItem("fcmierda_team_form_cache_v2");
          localStorage.removeItem("fcmierda_nextgame_cache");
          localStorage.removeItem("fcmierda_attendance_cache");
        } catch {
          // ignore
        }
      }

      const newMatchId = data.id;
      const targetUrl = newMatchId ? `/results#match-${newMatchId}` : "/results#match-details";

      if (notifyUsers) {
        setStatus("Saved match result! Sending notifications to subscribers...");
        const formattedDayMonth = formatDayMonth(lastMatch.date);
        const datePrefix = formattedDayMonth ? `${formattedDayMonth}: ` : "";
        const resultWord = gameResult === "win" ? "won" : gameResult === "loss" ? "lost" : gameResult === "draw" ? "drew" : "played";
        const resultTitleWord = gameResult === "win" ? "Win" : gameResult === "loss" ? "Loss" : gameResult === "draw" ? "Draw" : "Result";
        const scoreText = `${goalsFCMierda} - ${goalsOpponent}`;
        const autoTitle = `Match result: ${resultTitleWord} vs ${lastMatch.opponent || "opponent"} ⚽`;
        const resultPrefix = `${datePrefix}FC Mierda ${resultWord} (${scoreText}) against ${lastMatch.opponent || "our opponent"}.`;
        const defaultSuffix = motmVotingEnabled
          ? "Check out the goal scorers and vote for Man of the Match now!"
          : "Check out the goal scorers and match recap!";
        const fullBody = customNotificationText.trim()
          ? `${resultPrefix} ${customNotificationText.trim()}`
          : `${resultPrefix} ${defaultSuffix}`;

        try {
          const notifyRes = await fetch("/api/push/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "match_result",
              title: autoTitle,
              body: fullBody,
              url: targetUrl,
              matchResultData: {
                id: newMatchId,
                opponent: lastMatch.opponent,
                date: lastMatch.date,
                gameResult,
                goalsFCMierda,
                goalsOpponent,
                manOfTheMatch: fcmierdaManOfTheMatch,
              },
            }),
          });
          const notifyData = await notifyRes.json();
          if (notifyData?.sent && notifyData.sent > 0) {
            setStatus(`Saved! Match result notification sent to ${notifyData.sent} subscribers.`);
          }
        } catch (pushErr) {
          console.error("Failed to dispatch match result notification:", pushErr);
        }
      }

      const resetNote = resetNextGameToTbd
        ? data.nextGameReset
          ? ` Next match reset to TBD (${data.preservedLongTermCount ?? 0} long-term absences kept).`
          : " (Warning: next match could not be auto-reset to TBD)."
        : "";
      setStatus(`Saved!${resetNote} Redirecting...`);
      setTimeout(() => router.push(targetUrl), 1400);
    } catch (err) {
      setStatus("Network error while saving.");
      console.error(err);
    }
  };

  // Handle edit form changes
  function handleEditChange(field: keyof MatchResult, value: unknown) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, [field]: value };
      if (field === "goals_fcmierda" || field === "goals_opponent" || field === "goalsFCMierda" || field === "goalsOpponent") {
        const fc = Number(
          field === "goals_fcmierda" || field === "goalsFCMierda"
            ? value
            : (updated.goals_fcmierda ?? updated.goalsFCMierda ?? 0)
        );
        const opp = Number(
          field === "goals_opponent" || field === "goalsOpponent"
            ? value
            : (updated.goals_opponent ?? updated.goalsOpponent ?? 0)
        );
        const derived = fc > opp ? "win" : fc === opp ? "draw" : "loss";
        updated.gameResult = derived;
        updated.game_result = derived;
      }
      return updated;
    });
  }

  // Handle edit goal scorers
  function handleEditGoalScorerChange(idx: number, field: keyof GoalScorer, value: string) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const updated = [...(prev.goal_scorers || [])];
      updated[idx] = { ...updated[idx], [field]: value };
      if (field === "scorer" && value.trim() !== "" && !updated[idx].goalNumber) {
        const prevOpp = getPreviousOpponentScore(updated, idx);
        const oppGoals = prev.goals_opponent ?? prev.goalsOpponent ?? 0;
        const fcGoals = prev.goals_fcmierda ?? prev.goalsFCMierda ?? 0;
        const isScoreKnown = fcGoals > 0 || oppGoals > 0;
        const safeOpp = isScoreKnown ? Math.min(prevOpp, oppGoals) : prevOpp;
        updated[idx].goalNumber = `${idx + 1}-${safeOpp}`;
      }
      return { ...prev, goal_scorers: updated };
    });
  }

  // Remove goal scorer row
  function removeEditGoalScorer(idx: number) {
    setEditForm((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        goal_scorers: prev.goal_scorers.filter((_, i) => i !== idx),
      };
    });
  }

  // Save edited match result
  async function handleEditSave() {
    if (!editForm) return;
    setEditStatus("Saving...");
    // Only save filled goal scorers, explicitly keeping their ID to prevent the backend from deleting them
    const filteredGoalScorers = (editForm.goal_scorers || []).filter(
      (g: GoalScorer) => g.scorer && g.scorer.trim() !== ""
    ).map((g: GoalScorer) => ({
      id: g.id,
      scorer: g.scorer,
      assist: g.assist,
      goalNumber: g.goalNumber,
    }));
    // normalize attendance/support_coach (auto-include any pending typed supporter input)
    const attendanceArr = safeArray(editForm.attendance).map((s) => (s || "").trim()).filter(Boolean);
    const supportArr = [...safeArray(editForm.support_coach).map((s) => (s || "").trim()).filter(Boolean)];
    for (const n of splitNames(editNewSupporterName)) {
      if (!supportArr.some((s) => s.toLowerCase() === n.toLowerCase())) {
        supportArr.push(n);
      }
    }

    // Get timestamp in GMT+1 (Europe/Amsterdam)
    const now = new Date();
    const amsTime = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
    const hour = amsTime.getHours().toString().padStart(2, "0");
    const minute = amsTime.getMinutes().toString().padStart(2, "0");
    const day = amsTime.toLocaleString("en-US", { weekday: "short", timeZone: "Europe/Amsterdam" });
    const date = amsTime.getDate().toString().padStart(2, "0");
    const month = (amsTime.getMonth() + 1).toString().padStart(2, "0");
    const year = amsTime.getFullYear();
    const lastEdited = `${hour}:${minute} ${day} ${date}-${month}-${year}`;

    const payload: any = {
      id: editForm.id,
      date: editForm.date,
      opponent: editForm.opponent,
      location: editForm.location,
      competition: editForm.competition,
      gameResult: editForm.gameResult ?? editForm.game_result ?? "",
      game_result: editForm.gameResult ?? editForm.game_result ?? "",
      goalsFCMierda: editForm.goalsFCMierda ?? editForm.goals_fcmierda ?? 0,
      goals_fcmierda: editForm.goalsFCMierda ?? editForm.goals_fcmierda ?? 0,
      goalsOpponent: editForm.goalsOpponent ?? editForm.goals_opponent ?? 0,
      goals_opponent: editForm.goalsOpponent ?? editForm.goals_opponent ?? 0,
      fcmierda_man_of_the_match: editForm.fcmierda_man_of_the_match ?? editForm.fcmierdaManOfTheMatch ?? "",
      fcmierdaManOfTheMatch: editForm.fcmierda_man_of_the_match ?? editForm.fcmierdaManOfTheMatch ?? "",
      goal_scorers: filteredGoalScorers,
      goalScorers: filteredGoalScorers,
      attendance: attendanceArr,
      support_coach: supportArr,
      supportCoach: supportArr,
      youtube: editForm.youtube ?? "",
      match_summary: editForm.match_summary ?? editForm.matchSummary ?? "",
      matchSummary: editForm.match_summary ?? editForm.matchSummary ?? "",
      lastEdited,
    };

    const res = await fetch("/api/match-result", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setEditStatus(data.error ? `Error: ${data.error}` : `Error: ${res.status}`);
      return;
    }

    if (data.success === false) {
      setEditStatus(data.error ? `Error: ${data.error}` : "Failed to update match result");
      return;
    }

    if (editNotifyUsers) {
      setEditStatus("Saved! Sending notifications to subscribers...");
      const formattedDayMonth = formatDayMonth(editForm.date);
      const datePrefix = formattedDayMonth ? `${formattedDayMonth}: ` : "";
      const currentResult = editForm.gameResult ?? editForm.game_result ?? "";
      const resultWord = currentResult === "win" ? "won" : currentResult === "loss" ? "lost" : currentResult === "draw" ? "drew" : "played";
      const resultTitleWord = currentResult === "win" ? "Win" : currentResult === "loss" ? "Loss" : currentResult === "draw" ? "Draw" : "Result";
      const goalsFC = editForm.goalsFCMierda ?? editForm.goals_fcmierda ?? 0;
      const goalsOpp = editForm.goalsOpponent ?? editForm.goals_opponent ?? 0;
      const scoreText = `${goalsFC} - ${goalsOpp}`;
      const autoTitle = `Match result: ${resultTitleWord} vs ${editForm.opponent || "opponent"} ⚽`;
      const resultPrefix = `${datePrefix}FC Mierda ${resultWord} (${scoreText}) against ${editForm.opponent || "our opponent"}.`;
      const defaultSuffix = "Check out the goal scorers and match recap!";
      const fullBody = editCustomNotificationText.trim()
        ? `${resultPrefix} ${editCustomNotificationText.trim()}`
        : `${resultPrefix} ${defaultSuffix}`;
      const editTargetUrl = editForm.id ? `/results#match-${editForm.id}` : "/results#match-details";

      try {
        const notifyRes = await fetch("/api/push/notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "match_result",
            title: autoTitle,
            body: fullBody,
            url: editTargetUrl,
            matchResultData: {
              id: editForm.id,
              opponent: editForm.opponent,
              date: editForm.date,
              gameResult: currentResult,
              goalsFCMierda: goalsFC,
              goalsOpponent: goalsOpp,
              manOfTheMatch: editForm.fcmierda_man_of_the_match ?? editForm.fcmierdaManOfTheMatch ?? "",
            },
          }),
        });
        const notifyData = await notifyRes.json();
        if (notifyData?.sent && notifyData.sent > 0) {
          setEditStatus(`Saved! Match result notification sent to ${notifyData.sent} subscribers.`);
        } else {
          setEditStatus("Saved! The match result has been updated.");
        }
      } catch (pushErr) {
        console.error("Failed to dispatch match result notification:", pushErr);
        setEditStatus("Saved match result! (Push notifications could not be sent).");
      }
    } else {
      setEditStatus("Saved! The match result has been updated.");
    }

    setEditMode(false);
    setEditNotifyUsers(false);
    setEditCustomNotificationText("");

    // Refresh all results
    fetch(`/api/match-result?all=true&_t=${Date.now()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        setAllResults(data || []);
        // Find and select the updated result
        const updated = data.find((r: MatchResult) => r.id === editForm.id);
        setSelectedResult(updated || null);
      });
  }

  // Update this function to always ensure an empty row at the end in edit mode
  useEffect(() => {
    if (editMode && editForm && Array.isArray(editForm.goal_scorers)) {
      const last = editForm.goal_scorers[editForm.goal_scorers.length - 1];
      if (!last || (last.scorer && last.scorer.trim() !== "")) {
        setEditForm((prev) => prev ? {
          ...prev,
          goal_scorers: [
            ...(prev.goal_scorers || []),
            { scorer: "", assist: "", goalNumber: "" },
          ],
        } : prev);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode, editForm]);

  return (
    <div className={`relative min-h-screen flex flex-col items-center bg-gray-900 text-white overflow-x-hidden ${montserrat.className}`}>
      <Menu />

      <main className="w-full flex-1 flex flex-col items-center pt-24 sm:pt-36 pb-20 px-3.5 sm:px-6">
        {/* Top Breadcrumb & Jump Bar */}
        <div className="max-w-5xl w-full mb-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => router.push("/cms")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gray-900/90 hover:bg-gray-800 border border-gray-700 text-xs sm:text-sm font-semibold text-gray-200 hover:text-emerald-300 transition-all shadow-sm cursor-pointer"
          >
            <span>←</span>
            <span>Back to CMS</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                document.getElementById("fill-last-match")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="px-3.5 py-1.5 rounded-full bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-700/60 text-emerald-300 font-semibold text-xs transition-all cursor-pointer"
            >
              ⚽ Post Latest Result
            </button>
            <button
              type="button"
              onClick={() => {
                document.getElementById("edit-match-results")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="px-3.5 py-1.5 rounded-full bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 font-semibold text-xs transition-all cursor-pointer"
            >
              📝 Edit Past Matches
            </button>
          </div>
        </div>

        {/* Hero Header */}
        <div className="max-w-2xl w-full text-center mb-10">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-2xl mb-3 shadow-inner">
            🏆
          </div>
          <h1 className={`text-2xl sm:text-4xl font-black tracking-tight text-white mb-2 ${robotoSlab.className}`}>
            Manage Match Results
          </h1>
          <p className="text-xs sm:text-sm text-gray-400 font-medium max-w-lg mx-auto">
            Post newly concluded match results, record goal scorers & assists, assign Man of the Match, or update past scorelines.
          </p>
        </div>

        {dbError && (
          <div className="max-w-3xl w-full mx-auto mb-8">
            <DatabaseUnavailableNotice
              title="Match Records Database Restricted"
              description="Database connection is currently restricted or in quota cooldown. Live match history and past scores are temporarily offline. Submitting new results will be available once the database restores."
            />
          </div>
        )}

        {/* Section 1: Fill-in Last Match Result */}
        <div
          id="fill-last-match"
          className="max-w-3xl w-full rounded-2xl p-6 sm:p-10 text-white bg-gray-950/85 border border-gray-800 shadow-2xl backdrop-blur-md mx-auto mb-14"
        >
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-gray-800">
            <div>
              <h2 className={`text-xl sm:text-2xl font-bold text-white ${robotoSlab.className}`}>
                Post Concluded Match Result
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Automatically pre-filled with the latest scheduled matchday data.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-emerald-950/80 border border-emerald-700/60 text-emerald-300 text-xs font-bold">
              Step 1 of 2
            </span>
          </div>

          {/* Match Info Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mb-6">
            <div className="p-3 rounded-xl bg-gray-900/90 border border-gray-800">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">Date</span>
              <span className="text-xs sm:text-sm font-bold text-white block truncate mt-0.5">{lastMatch.date || "-"}</span>
            </div>
            <div className="p-3 rounded-xl bg-gray-900/90 border border-gray-800">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">Opponent</span>
              <span className="text-xs sm:text-sm font-bold text-white block truncate mt-0.5">{lastMatch.opponent || "-"}</span>
            </div>
            <div className="p-3 rounded-xl bg-gray-900/90 border border-gray-800">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">Competition</span>
              <span className="text-xs sm:text-sm font-bold text-white block truncate mt-0.5">{lastMatch.competition || "-"}</span>
            </div>
            <div className="p-3 rounded-xl bg-gray-900/90 border border-gray-800">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">Location</span>
              <span className="text-xs sm:text-sm font-bold text-white block truncate mt-0.5">{lastMatch.location || "-"}</span>
            </div>
          </div>

          {/* Main Submission Form */}
          <form onSubmit={handleSubmit} className="space-y-6">

            {/* Scoreline Counter - Fully responsive grid with zero text-overlap on mobile */}
            <div className="p-3 sm:p-5 rounded-2xl bg-gray-900/90 border border-gray-800 shadow-inner w-full">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-4 w-full">
                {/* FC Mierda Goals */}
                <div className="flex flex-col items-center min-w-0">
                  <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1.5 sm:mb-2 truncate max-w-full text-center">
                    FC Mierda
                  </span>
                  <div className="flex items-center justify-center gap-1 sm:gap-2.5 w-full">
                    <button
                      type="button"
                      onClick={() => setGoalsFCMierda((prev) => Math.max(0, prev - 1))}
                      className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-gray-800 hover:bg-gray-700 active:scale-95 border border-gray-700 text-white font-bold text-base sm:text-lg flex items-center justify-center transition-all cursor-pointer shrink-0"
                      aria-label="Decrease FC Mierda score"
                    >
                      -
                    </button>
                    <span className="text-2xl sm:text-4xl font-black font-mono w-7 sm:w-12 text-center text-white shrink-0">
                      {goalsFCMierda}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGoalsFCMierda((prev) => prev + 1)}
                      className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-gray-800 hover:bg-gray-700 active:scale-95 border border-gray-700 text-white font-bold text-base sm:text-lg flex items-center justify-center transition-all cursor-pointer shrink-0"
                      aria-label="Increase FC Mierda score"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Center Colon & Result Badge */}
                <div className="flex flex-col items-center justify-center px-1 shrink-0">
                  <span className="text-xl sm:text-3xl font-black text-gray-500 font-mono select-none">
                    :
                  </span>
                  <span
                    className={`mt-1 text-[9px] sm:text-[10px] font-mono uppercase font-black px-1.5 py-0.5 rounded border ${gameResult === "win"
                        ? "bg-emerald-950/80 text-emerald-300 border-emerald-500/50"
                        : gameResult === "draw"
                          ? "bg-amber-950/80 text-amber-300 border-amber-500/50"
                          : "bg-rose-950/80 text-rose-300 border-rose-500/50"
                      }`}
                  >
                    {gameResult ? gameResult.toUpperCase() : "VS"}
                  </span>
                </div>

                {/* Opponent Goals */}
                <div className="flex flex-col items-center min-w-0">
                  <span
                    className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-gray-300 mb-1.5 sm:mb-2 truncate max-w-full text-center"
                    title={lastMatch.opponent || "Opponent"}
                  >
                    {lastMatch.opponent || "Opponent"}
                  </span>
                  <div className="flex items-center justify-center gap-1 sm:gap-2.5 w-full">
                    <button
                      type="button"
                      onClick={() => setGoalsOpponent((prev) => Math.max(0, prev - 1))}
                      className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-gray-800 hover:bg-gray-700 active:scale-95 border border-gray-700 text-white font-bold text-base sm:text-lg flex items-center justify-center transition-all cursor-pointer shrink-0"
                      aria-label="Decrease opponent score"
                    >
                      -
                    </button>
                    <span className="text-2xl sm:text-4xl font-black font-mono w-7 sm:w-12 text-center text-white shrink-0">
                      {goalsOpponent}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGoalsOpponent((prev) => prev + 1)}
                      className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-gray-800 hover:bg-gray-700 active:scale-95 border border-gray-700 text-white font-bold text-base sm:text-lg flex items-center justify-center transition-all cursor-pointer shrink-0"
                      aria-label="Increase opponent score"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Goal Scorers & Assists Table - Only shown if FC Mierda scored at least 1 goal */}
            {goalsFCMierda > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider">
                    ⚽ Goal Scorers & Assists ({goalsFCMierda} {goalsFCMierda === 1 ? "goal" : "goals"})
                  </label>
                  <span className="text-[11px] text-gray-400">Add scorers in chronological order</span>
                </div>

                <datalist id="attendees-list">
                  {lastMatch.attendance.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>

                <div className="space-y-2">
                  {goalScorers.map((g, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col sm:flex-row gap-2 items-center p-2.5 rounded-xl bg-gray-900/90 border border-gray-800"
                    >
                      <input
                        type="text"
                        placeholder={`Goal #${idx + 1} Scorer (e.g. Rico)`}
                        value={g.scorer}
                        onChange={(e) => handleGoalScorerChange(idx, "scorer", e.target.value)}
                        list="attendees-list"
                        className="w-full sm:w-1/3 rounded-lg border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Assist by (optional)"
                        value={g.assist}
                        onChange={(e) => handleGoalScorerChange(idx, "assist", e.target.value)}
                        list="attendees-list"
                        className="w-full sm:w-1/3 rounded-lg border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                      />
                      <ScorelinePicker
                        goalIndex={idx + 1}
                        value={g.goalNumber}
                        onChange={(val) => handleGoalScorerChange(idx, "goalNumber", val)}
                        teamGoals={goalsFCMierda}
                        opponentGoals={goalsOpponent}
                        minOpponentGoals={getPreviousOpponentScore(goalScorers, idx)}
                        className="w-full sm:w-1/3"
                      />
                      {goalScorers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeGoalScorer(idx)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-950/60 border border-rose-800/60 text-rose-300 hover:text-white text-xs font-bold transition-colors"
                          title="Remove goal"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Man of the Match Team Voting & Admin Override */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-amber-950/25 to-gray-950/90 border border-amber-500/35 space-y-4">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  id="motmVotingEnabled"
                  checked={motmVotingEnabled}
                  onChange={(e) => setMotmVotingEnabled(e.target.checked)}
                  className="mt-0.5 w-4 h-4 text-amber-500 bg-black border-gray-700 rounded focus:ring-amber-500 cursor-pointer accent-amber-500"
                />
                <div className="flex-1">
                  <label
                    htmlFor="motmVotingEnabled"
                    className="text-xs sm:text-sm font-bold text-amber-300 cursor-pointer select-none flex items-center gap-1.5"
                  >
                    <span>🗳️</span> Enable Man of the Match voting for attending players, coaches &amp; supporters
                  </label>
                  <p className="text-[11px] sm:text-xs text-gray-300/90 mt-0.5 leading-relaxed">
                    Only attendees can vote once (no self-voting). Coach &amp; supporter votes count{" "}
                    <strong className="text-cyan-300">1.5x</strong>; ties go to the player with the fewest prior MOTM awards.
                  </p>
                </div>
              </div>

              {motmVotingEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Persistent 4-Digit PIN Code */}
                  <div className="p-3.5 rounded-xl bg-black/60 border border-amber-500/30 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="cmsMotmPinInput"
                        className="text-xs font-bold text-amber-200 flex items-center gap-1.5"
                      >
                        <span>🔑</span> Team Voting PIN (4 digits)
                      </label>
                      <span className="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-[10px] font-mono font-bold text-amber-300">
                        Active: {motmPinCode}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 leading-snug">
                      Stays active for all future matches until an admin updates it.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        id="cmsMotmPinInput"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={motmPinCode}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                          setMotmPinCode(digits);
                          if (pinStatusMsg) setPinStatusMsg("");
                        }}
                        placeholder="2017"
                        className="w-28 rounded-lg border border-amber-500/40 bg-gray-900 px-3 py-1.5 text-base font-mono font-black tracking-[0.25em] text-amber-200 text-center focus:border-amber-400 outline-none"
                      />
                      <button
                        type="button"
                        disabled={pinSaving || motmPinCode.length !== 4}
                        onClick={handleSavePinOnly}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-bold text-white transition-colors cursor-pointer"
                      >
                        {pinSaving ? "Saving..." : "Save PIN"}
                      </button>
                    </div>
                    {pinStatusMsg && (
                      <p className="text-[11px] text-emerald-400 font-medium">{pinStatusMsg}</p>
                    )}
                  </div>

                  {/* Voting Duration / Deadline */}
                  <div className="p-3.5 rounded-xl bg-black/60 border border-gray-800 space-y-2">
                    <label
                      htmlFor="motmDeadlinePreset"
                      className="text-xs font-bold text-gray-200 flex items-center gap-1.5"
                    >
                      <span>⏰</span> Voting Deadline
                    </label>
                    <p className="text-[11px] text-gray-400 leading-snug">
                      Closes early as soon as all attendees have voted, or automatically at the deadline.
                    </p>
                    <select
                      id="motmDeadlinePreset"
                      value={motmDeadlinePreset}
                      onChange={(e) => setMotmDeadlinePreset(e.target.value as DeadlinePreset)}
                      className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs text-white focus:border-amber-500 outline-none cursor-pointer"
                    >
                      <option value="next_day_12">Next day at 12:00 PM (Default)</option>
                      <option value="next_day_18">Next day at 6:00 PM</option>
                      <option value="hours_2">2 hours after posting</option>
                      <option value="hours_12">12 hours after posting</option>
                      <option value="hours_24">24 hours after posting</option>
                      <option value="hours_48">48 hours after posting</option>
                      <option value="custom">Custom date &amp; time...</option>
                    </select>
                    {motmDeadlinePreset === "custom" && (
                      <input
                        type="datetime-local"
                        value={motmCustomEndsAt}
                        onChange={(e) => setMotmCustomEndsAt(e.target.value)}
                        className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-white focus:border-amber-500 outline-none"
                        required
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Direct Admin Override or Manual Assignment */}
              {motmVotingEnabled ? (
                <details className="group rounded-xl bg-black/40 border border-gray-800 overflow-hidden">
                  <summary className="list-none cursor-pointer px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-gray-300 hover:text-white select-none">
                    <span>
                      👑 Or manually assign Man of the Match now (Admin Override)
                      {fcmierdaManOfTheMatch ? ` — Selected: ${fcmierdaManOfTheMatch}` : ""}
                    </span>
                    <span className="text-gray-400 group-open:rotate-180 transition-transform">▾</span>
                  </summary>
                  <div className="px-3.5 pb-3.5 pt-1 space-y-1.5 border-t border-gray-800/70">
                    <p className="text-[11px] text-gray-400">
                      Leave empty to let the team decide via voting. Only select a player here if you want to immediately override the winner.
                    </p>
                    <select
                      value={fcmierdaManOfTheMatch}
                      onChange={(e) => setFcmierdaManOfTheMatch(e.target.value)}
                      className="w-full rounded-xl border border-gray-700 bg-black/70 px-3.5 py-2 text-xs sm:text-sm text-white focus:border-amber-500 outline-none cursor-pointer"
                    >
                      <option value="">-- Let the team vote (No override) --</option>
                      {lastMatch.attendance.map((name, idx) => (
                        <option key={idx} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                </details>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                    ⭐ Manually Assign FC Mierda Man of the Match
                  </label>
                  <select
                    value={fcmierdaManOfTheMatch}
                    onChange={(e) => setFcmierdaManOfTheMatch(e.target.value)}
                    className="w-full rounded-xl border border-gray-700 bg-black/60 px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/40 outline-none transition-all cursor-pointer"
                  >
                    <option value="">Select player from matchday attendance</option>
                    {lastMatch.attendance.map((name, idx) => (
                      <option key={idx} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Squad Attendance Section */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-gray-900/60 border border-gray-800/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-gray-200">
                    👥 Squad Attendance ({lastMatch.attendance.length} {lastMatch.attendance.length === 1 ? "player" : "players"})
                  </span>
                  {lastMatch.supportCoach.length > 0 && (
                    <span className="text-cyan-400 text-[11px]">
                      + {lastMatch.supportCoach.length} Supporters/Coach
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-gray-400">
                  Click ✕ to remove or add extra/reserve below
                </span>
              </div>

              {lastMatch.attendance.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {lastMatch.attendance.map((name, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/70 border border-gray-800 text-xs text-gray-200 font-medium hover:border-gray-700 transition-colors"
                    >
                      <span>{name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttendee(name)}
                        className="text-gray-500 hover:text-rose-400 hover:bg-rose-950/40 w-4 h-4 rounded flex items-center justify-center transition-colors cursor-pointer text-[11px]"
                        title={`Remove ${name} from matchday squad`}
                        aria-label={`Remove ${name}`}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-amber-400/90 italic bg-amber-950/20 p-2.5 rounded-lg border border-amber-900/40">
                  No players in attendance yet. Add players or reserves below.
                </p>
              )}

              {/* Add Extra / Reserve Player */}
              <div className="pt-1 space-y-1.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      placeholder="Add extra player or reserve (e.g. Mike (Sub))..."
                      value={newAttendeeName}
                      onChange={(e) => {
                        setNewAttendeeName(e.target.value);
                        if (attendeeError) setAttendeeError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddAttendee();
                        }
                      }}
                      list="main-squad-datalist"
                      className="w-full rounded-lg border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white placeholder-gray-500 focus:border-emerald-500 outline-none"
                    />
                    <datalist id="main-squad-datalist">
                      {availableForLastMatch.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddAttendee()}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-xs font-bold text-white transition-all cursor-pointer shrink-0 flex items-center gap-1"
                  >
                    <span>+</span>
                    <span>Add</span>
                  </button>
                </div>
                {attendeeError && (
                  <p className="text-[11px] text-rose-400 font-medium pl-0.5">{attendeeError}</p>
                )}
              </div>

              {/* Supporters & Coach (1.5x voting weight) */}
              <div className="pt-2.5 border-t border-gray-800/80 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-semibold text-cyan-300">
                    📣 Attending Supporters &amp; Coach ({lastMatch.supportCoach.length}) —{" "}
                    <span className="text-[11px] font-normal text-cyan-200/80">1.5x vote weight</span>
                  </span>
                </div>
                {lastMatch.supportCoach.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {lastMatch.supportCoach.map((name, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-950/60 border border-cyan-500/40 text-xs text-cyan-200 font-medium"
                      >
                        <span>{name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSupporter(name)}
                          className="text-cyan-400 hover:text-rose-300 w-4 h-4 rounded-full flex items-center justify-center cursor-pointer text-[11px]"
                          aria-label={`Remove ${name}`}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-400 italic">
                    No attending coach or supporters listed. Add anyone who supported from the sideline below.
                  </p>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add attending coach or supporter (e.g. Victor, Pim)..."
                    value={newSupporterName}
                    onChange={(e) => setNewSupporterName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddSupporter();
                      }
                    }}
                    list="main-squad-datalist"
                    className="flex-1 rounded-lg border border-gray-700 bg-black/60 px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:border-cyan-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddSupporter()}
                    className="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-xs font-bold text-white transition-colors cursor-pointer shrink-0"
                  >
                    + Coach/Supp
                  </button>
                </div>
                {availableForLastMatch.filter(
                  (p) => !lastMatch.supportCoach.some((s) => s.toLowerCase() === p.toLowerCase())
                ).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[10px] text-gray-400 mr-1">Quick add:</span>
                    {availableForLastMatch
                      .filter(
                        (p) =>
                          !lastMatch.supportCoach.some((s) => s.toLowerCase() === p.toLowerCase())
                      )
                      .slice(0, 12)
                      .map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => handleAddSupporter(p)}
                          className="px-2 py-0.5 rounded-full bg-black/50 hover:bg-cyan-950/70 border border-gray-800 hover:border-cyan-500/50 text-[10px] text-gray-300 hover:text-cyan-200 transition-colors cursor-pointer"
                        >
                          + {p}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* Match Summary */}
            <div>
              <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Match Recap & Summary (Optional)
              </label>
              <textarea
                rows={3}
                value={matchSummary}
                onChange={(e) => setMatchSummary(e.target.value)}
                placeholder="Write highlights, turning points, great saves or post-match celebration notes..."
                className="w-full rounded-xl border border-gray-700 bg-black/60 px-4 py-2.5 text-xs sm:text-sm text-white placeholder-gray-500 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/40 outline-none transition-all"
              />
            </div>

            {/* Broadcast Notification Card */}
            <div className="p-4 sm:p-5 bg-gradient-to-b from-gray-900/90 to-gray-950 border border-emerald-800/40 rounded-2xl shadow-lg space-y-3.5">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  id="notifyMatchResult"
                  checked={notifyUsers}
                  onChange={(e) => setNotifyUsers(e.target.checked)}
                  className="mt-0.5 w-4 h-4 text-emerald-600 bg-black border-gray-700 rounded focus:ring-emerald-500 cursor-pointer accent-emerald-500"
                />
                <div className="flex-1">
                  <label htmlFor="notifyMatchResult" className="text-xs sm:text-sm font-bold text-emerald-300 cursor-pointer select-none flex items-center gap-1.5">
                    <span>🔔</span> Broadcast Match Result Push Alert to Subscribers
                  </label>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    Broadcasts match scoreline, result status, and direct link to the match recap.
                  </p>
                </div>
              </div>

              <div className="pt-1">
                <SubscriberStatsBadge theme="green" />
              </div>

              {notifyUsers && (
                <div className="mt-3 p-4 bg-black/60 border border-gray-800 rounded-xl space-y-3 text-xs sm:text-sm">
                  <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                    <span>📲</span> Result Push Notification Preview
                  </div>
                  <div className="p-3.5 bg-gray-900/90 rounded-xl border border-gray-800 space-y-1">
                    <div className="font-bold text-emerald-400 text-xs sm:text-sm">
                      📢 Match result: {gameResult === "win" ? "Win" : gameResult === "loss" ? "Loss" : gameResult === "draw" ? "Draw" : "Result"} vs {lastMatch.opponent || "opponent"} ⚽
                    </div>
                    <div className="text-gray-300 text-xs leading-relaxed">
                      <span className="font-semibold text-emerald-300">
                        {formatDayMonth(lastMatch.date) ? `${formatDayMonth(lastMatch.date)}: ` : ""}FC Mierda {gameResult === "win" ? "won" : gameResult === "loss" ? "lost" : gameResult === "draw" ? "drew" : "played"} ({goalsFCMierda} - {goalsOpponent}) against {lastMatch.opponent || "our opponent"}.
                      </span>{" "}
                      {customNotificationText.trim() ||
                        (motmVotingEnabled
                          ? "Check out the goal scorers and vote for Man of the Match now!"
                          : "Check out the goal scorers and match recap!")}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                      Custom Message Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={customNotificationText}
                      onChange={(e) => setCustomNotificationText(e.target.value)}
                      placeholder="e.g. Phenomenal comeback! Man of the Match awarded to our keeper."
                      className="w-full rounded-xl border border-gray-700 bg-black/80 px-3.5 py-2 text-xs sm:text-sm text-white placeholder-gray-500 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/40 outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Auto-reset upcoming fixture to TBD */}
            <div className="p-3.5 sm:p-4 bg-amber-950/25 border border-amber-500/35 rounded-xl flex items-start gap-3">
              <input
                type="checkbox"
                id="resetNextGameToTbd"
                checked={resetNextGameToTbd}
                onChange={(e) => setResetNextGameToTbd(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-amber-500 bg-black border-gray-700 rounded focus:ring-amber-500 cursor-pointer accent-amber-500"
              />
              <div>
                <label
                  htmlFor="resetNextGameToTbd"
                  className="text-xs sm:text-sm font-bold text-amber-300 cursor-pointer select-none flex items-center gap-1.5"
                >
                  <span>⏳</span> Automatically reset upcoming match to TBD (opponent, date &amp; kickoff unknown)
                </label>
                <p className="text-[11px] sm:text-xs text-gray-300/90 mt-0.5 leading-relaxed">
                  After saving, the upcoming fixture resets to <strong>TBD</strong> and matchday availability is cleared (long-term absences stay active).
                </p>
              </div>
            </div>

            {/* Save & Status Bar */}
            <div className="pt-2 flex flex-col sm:flex-row items-center gap-4">
              <button
                type="submit"
                className="w-full sm:w-auto px-8 py-3 rounded-full bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white shadow-lg shadow-emerald-600/25 hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
              >
                💾 Save Match Result
              </button>
              {status && (
                <div className="text-xs sm:text-sm font-semibold text-emerald-400 bg-emerald-950/50 border border-emerald-800/50 px-3.5 py-2 rounded-xl">
                  {status}
                </div>
              )}
            </div>
          </form>
        </div>

        {/* Section 2: Edit Past Match Results */}
        <div
          id="edit-match-results"
          className="max-w-5xl w-full rounded-2xl p-6 sm:p-10 text-white bg-gray-950/85 border border-gray-800 shadow-2xl backdrop-blur-md mx-auto"
        >
          <div className="pb-4 mb-6 border-b border-gray-800">
            <h2 className={`text-xl sm:text-2xl font-bold text-white ${robotoSlab.className}`}>
              Past Match Results History & Editor
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Select any past match from the archive table to edit scorelines, scorers, attendance, or add video links.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* List Table */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  Matches Archive ({allResults.length})
                </span>
                {allResults.length > 5 && (
                  <span className="text-[11px] text-gray-500 font-medium">
                    Showing {Math.min(archiveVisibleCount, allResults.length)} of {allResults.length}
                  </span>
                )}
              </div>
              <div
                onScroll={handleArchiveScroll}
                className="rounded-xl border border-gray-800 bg-gray-900/80 overflow-hidden shadow-inner max-h-[235px] overflow-y-auto"
              >
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-black/40 border-b border-gray-800 sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3 text-left text-gray-400 font-semibold">Date</th>
                      <th className="py-2.5 px-3 text-left text-gray-400 font-semibold">Opponent</th>
                      <th className="py-2.5 px-3 text-right text-gray-400 font-semibold">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60">
                    {allResults.slice(0, archiveVisibleCount).map((result, idx) => {
                      const isSelected = selectedResult && selectedResult.id === result.id;
                      const res = (result.gameResult || result.game_result || "").toLowerCase();
                      return (
                        <tr
                          key={result.id || idx}
                          onClick={() => {
                            setSelectedResult(result);
                            scrollToMatchEditor();
                          }}
                          className={`cursor-pointer transition-colors ${isSelected
                              ? "bg-emerald-950/60 text-emerald-200 font-semibold"
                              : "hover:bg-gray-800/70 text-gray-300"
                            }`}
                        >
                          <td className="py-2.5 px-3 whitespace-nowrap">{result.date}</td>
                          <td className="py-2.5 px-3 font-medium truncate max-w-[120px] text-white">
                            {result.opponent}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${res === "win"
                                  ? "bg-emerald-950 text-emerald-400 border border-emerald-800/60"
                                  : res === "loss" || res === "lost"
                                    ? "bg-rose-950 text-rose-400 border border-rose-800/60"
                                    : res === "draw"
                                      ? "bg-amber-950 text-amber-400 border border-amber-800/60"
                                      : "bg-gray-800 text-gray-400"
                                }`}
                            >
                              {res || "-"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {archiveVisibleCount < allResults.length && (
                <button
                  type="button"
                  onClick={() => setArchiveVisibleCount((prev) => Math.min(prev + 5, allResults.length))}
                  className="mt-2 py-1.5 px-3 rounded-lg text-center text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 bg-gray-900/60 hover:bg-gray-900 border border-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>↓ Scroll down for more ({allResults.length - archiveVisibleCount} remaining)</span>
                </button>
              )}
            </div>

            {/* Selected Match Details / Editor View */}
            <div id="selected-match-editor" className="lg:col-span-7 scroll-mt-24 sm:scroll-mt-8">
              {selectedResult ? (
                <div className="rounded-xl border border-gray-800 bg-gray-900/90 p-5 sm:p-6 shadow-xl">
                  {!editMode ? (
                    <div className="space-y-4 text-xs sm:text-sm">
                      <div className="flex items-center justify-between pb-3 border-b border-gray-800">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold text-white">
                            vs {selectedResult.opponent}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${(selectedResult.gameResult || selectedResult.game_result) === "win"
                                ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                                : (selectedResult.gameResult || selectedResult.game_result) === "loss"
                                  ? "bg-rose-950 text-rose-400 border border-rose-800"
                                  : "bg-amber-950 text-amber-400 border border-amber-800"
                              }`}
                          >
                            {selectedResult.gameResult || selectedResult.game_result || "-"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditMode(true);
                            setEditForm({
                              ...selectedResult,
                              attendance: safeArray(selectedResult.attendance),
                              support_coach: safeArray(selectedResult.support_coach),
                              goal_scorers: Array.isArray(selectedResult.goal_scorers)
                                ? selectedResult.goal_scorers
                                : [],
                            });
                            setEditNotifyUsers(false);
                            setEditCustomNotificationText("");
                            scrollToMatchEditor();
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold text-xs text-white shadow transition-all cursor-pointer"
                        >
                          ✏️ Edit Match
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-gray-400 block">Date</span>
                          <span className="text-white font-medium">{selectedResult.date}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Score</span>
                          <span className="text-emerald-400 font-black font-mono">
                            {selectedResult.goals_fcmierda ?? selectedResult.goalsFCMierda ?? 0} - {selectedResult.goals_opponent ?? selectedResult.goalsOpponent ?? 0}
                          </span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Competition</span>
                          <span className="text-white font-medium">{selectedResult.competition || "-"}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Location</span>
                          <span className="text-white font-medium">{selectedResult.location || "-"}</span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-gray-400 block">Man of the Match</span>
                          <span className="text-amber-300 font-bold">
                            ⭐ {selectedResult.fcmierda_man_of_the_match || selectedResult.fcmierdaManOfTheMatch || (selectedResult.motm_voting_open ? "Voting in progress..." : "None assigned")}
                            {selectedResult.motm_admin_override && (
                              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-purple-950 border border-purple-500/40 text-purple-200 font-semibold">
                                Admin Override
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Live MOTM Team Voting & Audit Panel */}
                      <CmsMotmAuditPanel
                        matchId={selectedResult.id}
                        refreshKey={JSON.stringify([
                          selectedResult.attendance,
                          selectedResult.support_coach,
                          selectedResult.fcmierda_man_of_the_match,
                        ])}
                        onMatchUpdated={() => refreshAllResults(selectedResult.id)}
                      />

                      {/* Goals Table */}
                      <div>
                        <span className="text-gray-400 block font-semibold mb-1">Goals & Assists</span>
                        {selectedResult.goal_scorers && selectedResult.goal_scorers.length > 0 ? (
                          <div className="space-y-1">
                            {selectedResult.goal_scorers.map((g: GoalScorer, idx: number) => (
                              <div key={idx} className="flex items-center gap-2 p-1.5 rounded bg-black/50 text-xs">
                                <span className="font-bold text-emerald-400 w-10">{g.goalNumber || "Goal"}</span>
                                <span className="font-semibold text-white flex-1">{g.scorer}</span>
                                <span className="text-gray-400">{g.assist ? `(Assist: ${g.assist})` : "-"}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-500 italic">No goal details logged.</span>
                        )}
                      </div>

                      {/* Squad Attendance in Inspector */}
                      <div>
                        <span className="text-gray-400 block font-semibold mb-1 text-xs">
                          Squad Attendance ({safeArray(selectedResult.attendance).length} players)
                        </span>
                        {safeArray(selectedResult.attendance).length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {safeArray(selectedResult.attendance).map((name: string, idx: number) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-md bg-black/60 border border-gray-800 text-[11px] text-gray-300 font-medium"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-500 italic text-xs">No attendance data recorded.</span>
                        )}
                      </div>

                      {/* Supporters & Coach in Inspector */}
                      {safeArray(selectedResult.support_coach).length > 0 && (
                        <div>
                          <span className="text-cyan-400 block font-semibold mb-1 text-xs">
                            📣 Supporters &amp; Coach ({safeArray(selectedResult.support_coach).length}) — 1.5x vote weight
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {safeArray(selectedResult.support_coach).map((name: string, idx: number) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-500/40 text-[11px] text-cyan-200 font-medium"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Match Summary */}
                      {(selectedResult.match_summary || selectedResult.matchSummary) && (
                        <div>
                          <span className="text-gray-400 block font-semibold mb-1">Match Recap</span>
                          <p className="p-3 rounded-lg bg-black/40 border border-gray-800 text-gray-300 text-xs leading-relaxed whitespace-pre-wrap">
                            {selectedResult.match_summary || selectedResult.matchSummary}
                          </p>
                        </div>
                      )}

                      {/* Video Link */}
                      {selectedResult.youtube && (
                        <div className="text-xs">
                          <span className="text-gray-400 block font-semibold mb-1">Video</span>
                          <a
                            href={selectedResult.youtube}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-400 hover:text-emerald-300 underline break-all"
                          >
                            {selectedResult.youtube}
                          </a>
                        </div>
                      )}

                      {editStatus && (
                        <div className="p-3 bg-emerald-950/70 border border-emerald-800/70 rounded-xl text-emerald-300 text-xs font-semibold">
                          {editStatus}
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Edit Form */
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleEditSave();
                      }}
                      className="space-y-4 text-xs sm:text-sm"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-gray-800">
                        <span className="text-sm font-bold text-emerald-400">Editing Match Details</span>
                        <button
                          type="button"
                          onClick={() => setEditMode(false)}
                          className="text-xs text-gray-400 hover:text-gray-200"
                        >
                          ✕ Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-gray-300 mb-1">Date</label>
                          <input
                            type="date"
                            value={editForm?.date || ""}
                            onChange={(e) => handleEditChange("date", e.target.value)}
                            className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-300 mb-1">Opponent</label>
                          <input
                            type="text"
                            value={editForm?.opponent || ""}
                            onChange={(e) => handleEditChange("opponent", e.target.value)}
                            className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-300 mb-1">Location</label>
                          <input
                            type="text"
                            value={editForm?.location || ""}
                            onChange={(e) => handleEditChange("location", e.target.value)}
                            className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-300 mb-1">Competition</label>
                          <input
                            type="text"
                            value={editForm?.competition || ""}
                            onChange={(e) => handleEditChange("competition", e.target.value)}
                            className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                            required
                          />
                        </div>
                      </div>

                      {/* Result & Score */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-gray-300 mb-1">Game Result</label>
                          <select
                            value={editForm?.gameResult || editForm?.game_result || ""}
                            onChange={(e) => handleEditChange("gameResult", e.target.value)}
                            className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none cursor-pointer"
                            required
                          >
                            <option value="">Select result</option>
                            <option value="win">Win</option>
                            <option value="draw">Draw</option>
                            <option value="loss">Loss</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-400 mb-1">FC Mierda Goals</label>
                          <input
                            type="number"
                            value={editForm?.goals_fcmierda ?? editForm?.goalsFCMierda ?? 0}
                            onChange={(e) => handleEditChange("goals_fcmierda", Number(e.target.value))}
                            className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none text-center font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-300 mb-1">Opponent Goals</label>
                          <input
                            type="number"
                            value={editForm?.goals_opponent ?? editForm?.goalsOpponent ?? 0}
                            onChange={(e) => handleEditChange("goals_opponent", Number(e.target.value))}
                            className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none text-center font-bold"
                          />
                        </div>
                      </div>

                      {/* Goal Scorers Editor - Only shown if FC Mierda scored at least 1 goal */}
                      {(editForm?.goals_fcmierda ?? editForm?.goalsFCMierda ?? 0) > 0 && (
                        <div>
                          <label className="block text-xs font-semibold text-gray-300 mb-1">
                            ⚽ Goal Scorers & Assists ({editForm?.goals_fcmierda ?? editForm?.goalsFCMierda} goals)
                          </label>
                          <datalist id="edit-attendees-list">
                            {safeArray(editForm?.attendance).map((name: string) => (
                              <option key={name} value={name} />
                            ))}
                          </datalist>
                          <div className="space-y-1.5">
                            {(editForm?.goal_scorers || [{ scorer: "", assist: "", goalNumber: "" }]).map((g, idx) => (
                              <div key={idx} className="flex gap-2 items-center">
                                <input
                                  type="text"
                                  placeholder="Scorer"
                                  value={g.scorer}
                                  onChange={(e) => handleEditGoalScorerChange(idx, "scorer", e.target.value)}
                                  list="edit-attendees-list"
                                  className="w-1/3 rounded-lg border border-gray-700 bg-black/60 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 outline-none"
                                />
                                <input
                                  type="text"
                                  placeholder="Assist"
                                  value={g.assist}
                                  onChange={(e) => handleEditGoalScorerChange(idx, "assist", e.target.value)}
                                  list="edit-attendees-list"
                                  className="w-1/3 rounded-lg border border-gray-700 bg-black/60 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 outline-none"
                                />
                                <ScorelinePicker
                                  goalIndex={idx + 1}
                                  value={g.goalNumber}
                                  onChange={(val) => handleEditGoalScorerChange(idx, "goalNumber", val)}
                                  teamGoals={editForm?.goals_fcmierda ?? editForm?.goalsFCMierda ?? 0}
                                  opponentGoals={editForm?.goals_opponent ?? editForm?.goalsOpponent ?? 0}
                                  minOpponentGoals={getPreviousOpponentScore(editForm?.goal_scorers || [], idx)}
                                  className="w-1/3"
                                  compact
                                />
                                {(editForm?.goal_scorers?.length ?? 0) > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeEditGoalScorer(idx)}
                                    className="px-2 py-1 rounded bg-rose-950/60 border border-rose-800 text-rose-300 hover:text-white text-xs font-bold"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Man of the Match (Below Goal Scorers & Assists) */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-amber-300">
                          ⭐ Man of the Match (Admin Override)
                        </label>
                        <select
                          value={editForm?.fcmierda_man_of_the_match ?? editForm?.fcmierdaManOfTheMatch ?? ""}
                          onChange={(e) => handleEditChange("fcmierda_man_of_the_match", e.target.value)}
                          className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none cursor-pointer"
                        >
                          <option value="">-- Select Man of the Match --</option>
                          {(safeArray(editForm?.attendance) || []).map((name: string, idx: number) => (
                            <option key={idx} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-gray-400 leading-snug">
                          Selecting a different player here manually overrides the Man of the Match winner. All submitted team votes remain permanently stored in the database.
                        </p>
                      </div>

                      {editForm?.id && (
                        <CmsMotmAuditPanel
                          matchId={editForm.id}
                          onMatchUpdated={() => refreshAllResults(editForm.id)}
                        />
                      )}

                      {/* Squad Attendance Editor */}
                      <div className="p-3 sm:p-3.5 rounded-xl bg-black/50 border border-gray-800 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <label className="font-semibold text-gray-300">
                            👥 Squad Attendance ({safeArray(editForm?.attendance).length} players)
                          </label>
                          <span className="text-[10px] text-gray-400">Add reserve or remove players</span>
                        </div>

                        {safeArray(editForm?.attendance).length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {safeArray(editForm?.attendance).map((name: string, idx: number) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-gray-900 border border-gray-800 text-xs text-gray-200"
                              >
                                <span>{name}</span>
                                <button
                                  type="button"
                                  onClick={() => removeEditAttendance(idx)}
                                  className="text-gray-500 hover:text-rose-400 hover:bg-rose-950/40 w-3.5 h-3.5 rounded flex items-center justify-center font-bold text-[10px] transition-colors cursor-pointer"
                                  title={`Remove ${name}`}
                                >
                                  ✕
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-gray-500 italic">No attendance data recorded.</p>
                        )}

                        <div className="flex gap-2 pt-0.5">
                          <input
                            type="text"
                            placeholder="Add player or reserve..."
                            value={newAttendanceName}
                            onChange={(e) => setNewAttendanceName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (newAttendanceName.trim()) {
                                  addEditAttendance(newAttendanceName.trim());
                                }
                              }
                            }}
                            list="edit-squad-datalist"
                            className="flex-1 rounded-lg border border-gray-700 bg-black/60 px-2.5 py-1.5 text-xs text-white placeholder-gray-500 focus:border-emerald-500 outline-none"
                          />
                          <datalist id="edit-squad-datalist">
                            {availableForEditMatch.map((p) => (
                              <option key={p} value={p} />
                            ))}
                          </datalist>
                          <button
                            type="button"
                            onClick={() => {
                              if (newAttendanceName.trim()) {
                                addEditAttendance(newAttendanceName.trim());
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-all cursor-pointer"
                          >
                            + Add
                          </button>
                        </div>

                        {/* Supporters & Coach in Edit Form (1.5x voting weight) */}
                        <div className="pt-2 border-t border-gray-800 space-y-2">
                          <label className="block text-xs font-semibold text-cyan-300">
                            📣 Supporters &amp; Coach ({safeArray(editForm?.support_coach).length}) — 1.5x vote weight
                          </label>
                          {safeArray(editForm?.support_coach).length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {safeArray(editForm?.support_coach).map((name: string, idx: number) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-xs text-cyan-200"
                                >
                                  <span>{name}</span>
                                  <button
                                    type="button"
                                    onClick={() => removeEditSupporter(idx)}
                                    className="text-cyan-400 hover:text-rose-300 w-3.5 h-3.5 rounded-full flex items-center justify-center font-bold text-[10px] cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="Add coach or supporter..."
                              value={editNewSupporterName}
                              onChange={(e) => setEditNewSupporterName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  addEditSupporter();
                                }
                              }}
                              list="edit-squad-datalist"
                              className="flex-1 rounded-lg border border-gray-700 bg-black/60 px-2.5 py-1.5 text-xs text-white placeholder-gray-500 focus:border-cyan-500 outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => addEditSupporter()}
                              className="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-xs font-semibold text-white transition-all cursor-pointer"
                            >
                              + Add
                            </button>
                          </div>
                          {availableForEditMatch.filter(
                            (p) =>
                              !safeArray(editForm?.support_coach).some(
                                (s) => s.toLowerCase() === p.toLowerCase()
                              )
                          ).length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              <span className="text-[10px] text-gray-400 mr-1">Quick add:</span>
                              {availableForEditMatch
                                .filter(
                                  (p) =>
                                    !safeArray(editForm?.support_coach).some(
                                      (s) => s.toLowerCase() === p.toLowerCase()
                                    )
                                )
                                .slice(0, 12)
                                .map((p) => (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => addEditSupporter(p)}
                                    className="px-2 py-0.5 rounded-full bg-black/50 hover:bg-cyan-950/70 border border-gray-800 hover:border-cyan-500/50 text-[10px] text-gray-300 hover:text-cyan-200 transition-colors cursor-pointer"
                                  >
                                    + {p}
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* YouTube Video Link */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">YouTube Video Link</label>
                        <input
                          type="text"
                          value={editForm?.youtube || ""}
                          onChange={(e) => handleEditChange("youtube", e.target.value)}
                          placeholder="https://youtube.com/watch?v=..."
                          className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>

                      {/* Match Summary */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">Match Recap / Summary</label>
                        <textarea
                          rows={3}
                          value={editForm?.match_summary ?? editForm?.matchSummary ?? ""}
                          onChange={(e) => handleEditChange("match_summary", e.target.value)}
                          className="w-full rounded-xl border border-gray-700 bg-black/60 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
                          placeholder="Recap notes..."
                        />
                      </div>

                      {/* Notification on Edit */}
                      <div className="p-3.5 rounded-xl bg-black/50 border border-emerald-800/40 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="editNotifyMatchResult"
                            checked={editNotifyUsers}
                            onChange={(e) => setEditNotifyUsers(e.target.checked)}
                            className="w-4 h-4 text-emerald-600 bg-black border-gray-700 rounded focus:ring-emerald-500 cursor-pointer accent-emerald-500"
                          />
                          <label htmlFor="editNotifyMatchResult" className="text-xs font-bold text-emerald-300 cursor-pointer">
                            🔔 Send updated result notification to subscribers
                          </label>
                        </div>
                        {editNotifyUsers && (
                          <input
                            type="text"
                            value={editCustomNotificationText}
                            onChange={(e) => setEditCustomNotificationText(e.target.value)}
                            placeholder="Optional custom message note"
                            className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-white focus:border-emerald-500 outline-none"
                          />
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-3 pt-2">
                        <button
                          type="submit"
                          className="px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 font-bold text-xs sm:text-sm text-white shadow transition-all cursor-pointer"
                        >
                          💾 Save Changes
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditMode(false);
                            setEditNotifyUsers(false);
                            setEditCustomNotificationText("");
                          }}
                          className="px-5 py-2.5 rounded-full bg-gray-800 hover:bg-gray-700 font-semibold text-xs sm:text-sm text-gray-300 transition-all cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      {editStatus && (
                        <div className="p-2.5 bg-emerald-950/70 border border-emerald-800/70 rounded-xl text-emerald-300 text-xs font-semibold">
                          {editStatus}
                        </div>
                      )}
                    </form>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-8 text-gray-500 text-center text-sm">
                  Select any match result from the left table to inspect or edit details.
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
