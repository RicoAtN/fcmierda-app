"use client";

import React, { useEffect, useId, useRef, useState } from "react";

declare module "react" {
  interface ButtonHTMLAttributes<T> {
    command?: string;
    commandfor?: string;
  }
}

export interface MatchShareProps {
  matchId: number;
  opponent: string;
  goalsFCMierda?: number | string;
  goalsOpponent?: number | string;
  gameResult?: string;
  votingOpen?: boolean;
  votingEndsAt?: string | null;
  winner?: string;
  compact?: boolean;
}

let lastAnnouncement = "";

function formatDeadlineShort(iso?: string | null): string {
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

function getOutcomeText(gameResult?: string): { label: string; emoji: string } {
  const norm = String(gameResult || "").trim().toLowerCase();
  if (norm === "win" || norm === "won") return { label: "Victory", emoji: "🏆" };
  if (norm === "draw") return { label: "Draw", emoji: "🤝" };
  if (norm === "loss" || norm === "lost") return { label: "Defeat", emoji: "⚔️" };
  return { label: "Full Time", emoji: "⚽" };
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

export default function MatchShareBar({
  matchId,
  opponent,
  goalsFCMierda,
  goalsOpponent,
  gameResult,
  votingOpen,
  votingEndsAt,
  winner,
  compact = false,
}: MatchShareProps) {
  const uid = useId();
  const urlTargetId = `match-share-url-${uid}`;
  const copyBtnRef = useRef<HTMLButtonElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [origin, setOrigin] = useState<string>("https://www.fcmierda.nl");
  const [canNativeShare, setCanNativeShare] = useState<boolean>(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
    }
  }, []);

  const scoreFc = goalsFCMierda ?? "-";
  const scoreOpp = goalsOpponent ?? "-";
  const outcome = getOutcomeText(gameResult);
  const shareUrl = votingOpen
    ? `${origin}/results?matchId=${matchId}&vote=1#motm-vote`
    : `${origin}/results?matchId=${matchId}#match-details`;

  const shareTitle = votingOpen
    ? `⭐ Vote MotM: FC Mierda ${scoreFc} - ${scoreOpp} ${opponent}`
    : `⚽ FC Mierda ${scoreFc} - ${scoreOpp} ${opponent} | Match Report`;

  const shareText = votingOpen
    ? `⚽ FC Mierda ${scoreFc} - ${scoreOpp} ${opponent} (${outcome.label} ${outcome.emoji})\n⭐ Man of the Match voting is OPEN until ${formatDeadlineShort(votingEndsAt)}!\nTap the link to vote (Players 1x · Coaches/Supporters 1.5x):`
    : winner?.trim()
    ? `⚽ FC Mierda ${scoreFc} - ${scoreOpp} ${opponent} (${outcome.label} ${outcome.emoji})\n⭐ Man of the Match: ${winner.trim()}\nView full match report, goals & stats:`
    : `⚽ FC Mierda ${scoreFc} - ${scoreOpp} ${opponent} (${outcome.label} ${outcome.emoji})\nView full match report, goals & stats:`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;

  // Report copy outcome via data-copied / data-failed + external role="status" live region
  // following modern-web-guidance copy-button (opacity toggle, timer reset, VoiceOver dedup)
  const reportCopy = (ok: boolean) => {
    const button = copyBtnRef.current;
    const tip = tipRef.current;
    if (!button || !tip) return;

    if (timerRef.current) clearTimeout(timerRef.current);
    button.removeAttribute("data-copied");
    button.removeAttribute("data-failed");

    let message = ok ? "Link copied" : "Copy failed";
    if (message === lastAnnouncement) message += "\u00A0";
    lastAnnouncement = message;

    tip.textContent = "";
    void button.offsetWidth;
    button.setAttribute(ok ? "data-copied" : "data-failed", "");
    setCopyState(ok ? "copied" : "failed");

    requestAnimationFrame(() => {
      if (tipRef.current) tipRef.current.textContent = message;
    });

    timerRef.current = setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      if (tipRef.current) tipRef.current.textContent = "";
      setCopyState("idle");
    }, 2200);
  };

  // Single copy path shared between native Invoker Commands (`command="--copy"`)
  // and the click fallback for browsers without CommandEvent.
  useEffect(() => {
    const performCopy = async (target: HTMLElement) => {
      const text =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
          ? target.value
          : (target.textContent || "").trim();
      if (!text) return;

      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else if (!legacyCopy(text)) {
          throw new Error("Copy failed");
        }
        reportCopy(true);
      } catch {
        try {
          if (legacyCopy(text)) {
            reportCopy(true);
          } else {
            reportCopy(false);
          }
        } catch {
          reportCopy(false);
        }
      }
    };

    if ("CommandEvent" in window) {
      const onCommand = (event: Event) => {
        const ce = event as Event & { command?: string; source?: HTMLElement };
        if (ce.command === "--copy" && ce.source === copyBtnRef.current) {
          const target = event.target as HTMLElement | null;
          if (target) performCopy(target);
        }
      };
      document.addEventListener("command", onCommand, true);
      return () => {
        document.removeEventListener("command", onCommand, true);
        if (timerRef.current) clearTimeout(timerRef.current);
      };
    }

    const onClickFallback = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const el = (event.target as HTMLElement | null)?.closest?.(
        'button[command="--copy"]'
      ) as HTMLButtonElement | null;
      if (!el || el !== copyBtnRef.current) return;
      const targetId = el.getAttribute("commandfor");
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) performCopy(target);
    };

    document.addEventListener("click", onClickFallback);
    return () => {
      document.removeEventListener("click", onClickFallback);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleNativeShare = async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") return;
    try {
      await navigator.share({
        title: shareTitle,
        text: shareText,
        url: shareUrl,
      });
    } catch (err) {
      // Ignore user cancellation (AbortError)
      if ((err as DOMException)?.name !== "AbortError") {
        // Fallback to copying link if native share fails unexpectedly
        const target = document.getElementById(urlTargetId);
        if (target && copyBtnRef.current) {
          copyBtnRef.current.click();
        }
      }
    }
  };

  return (
    <div
      className={
        compact
          ? "flex flex-wrap items-center justify-end gap-1.5 mb-3 pb-3 border-b border-gray-800/60"
          : "flex flex-wrap items-center justify-center gap-2 mt-4"
      }
    >
      {/* Hidden read-only source element for Invoker Command `commandfor` */}
      <span id={urlTargetId} className="sr-only">
        {shareUrl}
      </span>

      {/* Primary WhatsApp Direct Share Link */}
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center justify-center gap-1.5 min-w-[24px] rounded-full bg-emerald-950/80 hover:bg-emerald-800/90 border border-emerald-500/45 hover:border-emerald-400 text-emerald-200 hover:text-white font-semibold transition-all shadow-sm cursor-pointer ${
          compact ? "min-h-[28px] px-2.5 py-1 text-[11px]" : "min-h-[34px] px-3.5 py-1.5 text-xs font-bold"
        }`}
        title={
          votingOpen
            ? "Share Man of the Match voting link on WhatsApp"
            : "Share this match report on WhatsApp"
        }
      >
        <svg
          className={compact ? "w-3 h-3 fill-current shrink-0" : "w-3.5 h-3.5 fill-current shrink-0"}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.59 5.96L0 24l6.29-1.65a11.88 11.88 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.17-3.47-8.42ZM12.06 21.8h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.73.98.99-3.64-.24-.37a9.87 9.87 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7.01c0 5.46-4.45 9.9-9.9 9.9Zm5.43-7.42c-.3-.15-1.76-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.48-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
        </svg>
        <span>{votingOpen ? "Share Vote" : "WhatsApp"}</span>
      </a>

      {/* Native OS Share Sheet (shown on mobile & supported browsers) */}
      {canNativeShare && (
        <button
          type="button"
          onClick={handleNativeShare}
          className={`inline-flex items-center justify-center gap-1 min-w-[24px] rounded-full bg-gray-800/80 hover:bg-gray-700 border border-gray-700 hover:border-gray-500 text-gray-200 hover:text-white font-semibold transition-all cursor-pointer ${
            compact ? "min-h-[28px] px-2.5 py-1 text-[11px]" : "min-h-[34px] px-3 py-1.5 text-xs"
          }`}
        >
          <span aria-hidden="true">📤</span>
          <span>Share</span>
        </button>
      )}

      {/* Copy Direct Link Button (Invoker Commands + progressive fallback + external role="status" bubble) */}
      <span className="relative inline-flex items-center">
        <button
          ref={copyBtnRef}
          type="button"
          command="--copy"
          commandfor={urlTargetId}
          className={`inline-flex items-center justify-center gap-1 min-w-[24px] rounded-full bg-black/50 hover:bg-gray-800 border border-gray-700 hover:border-amber-500/50 data-[copied]:border-emerald-400 data-[copied]:text-emerald-300 data-[failed]:border-rose-400 data-[failed]:text-rose-300 text-gray-300 hover:text-white font-semibold transition-all cursor-pointer ${
            compact ? "min-h-[28px] px-2.5 py-1 text-[11px]" : "min-h-[34px] px-3 py-1.5 text-xs"
          }`}
        >
          <span aria-hidden="true">
            {copyState === "copied" ? "✓" : copyState === "failed" ? "!" : "🔗"}
          </span>
          <span>{copyState === "copied" ? "Copied!" : "Copy Link"}</span>
        </button>
        <span
          ref={tipRef}
          role="status"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -top-8 whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-bold shadow-lg border transition-opacity duration-150 motion-reduce:transition-opacity ${
            copyState === "copied"
              ? "opacity-100 bg-emerald-950/95 border-emerald-500/60 text-emerald-200"
              : copyState === "failed"
              ? "opacity-100 bg-rose-950/95 border-rose-500/60 text-rose-200"
              : "opacity-0 bg-gray-900 border-gray-700 text-gray-200"
          }`}
        />
      </span>
    </div>
  );
}
