"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const DEDUPE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes per unique path per session
const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|whatsapp|facebookexternalhit|facebot|twitterbot|discordbot|telegrambot|linkedinbot|preview|headless|lighthouse|uptimerobot|pingdom|vercel/i;

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let sid = sessionStorage.getItem("fcm_session_id");
    if (!sid) {
      sid = "sid_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 9);
      sessionStorage.setItem("fcm_session_id", sid);
    }
    return sid;
  } catch {
    return "";
  }
}

function wasRecentlyTracked(pathKey: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = sessionStorage.getItem("fcm_pv_recent");
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    const now = Date.now();
    if (map[pathKey] && now - map[pathKey] < DEDUPE_WINDOW_MS) {
      return true;
    }
    // Prune stale entries and record this path
    for (const k of Object.keys(map)) {
      if (now - map[k] >= DEDUPE_WINDOW_MS) delete map[k];
    }
    map[pathKey] = now;
    sessionStorage.setItem("fcm_pv_recent", JSON.stringify(map));
    return false;
  } catch {
    return false;
  }
}

export default function PageViewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;

    // Skip CMS admin routes (filtered out of visitor stats anyway, saves DB wakeups)
    if (pathname.startsWith("/cms")) return;

    // Skip automated browsers / link preview crawlers
    if (
      typeof navigator !== "undefined" &&
      (navigator.webdriver || BOT_UA_REGEX.test(navigator.userAgent || ""))
    ) {
      return;
    }

    const query = searchParams?.toString();
    const currentKey = query ? `${pathname}?${query}` : pathname;

    if (lastTrackedRef.current === currentKey) return;
    lastTrackedRef.current = currentKey;

    // Deduplicate repeat back/forward visits to the same path within 15 minutes
    if (wasRecentlyTracked(pathname)) return;

    const sessionId = getOrCreateSessionId();
    const payload = {
      path: pathname,
      search: query || "",
      referrer: typeof document !== "undefined" ? document.referrer || "direct" : "direct",
      sessionId,
    };

    const endpoint = "/api/analytics/track";

    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      try {
        const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
        const sent = navigator.sendBeacon(endpoint, blob);
        if (sent) return;
      } catch {
        // Fall back to fetch below
      }
    }

    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Ignore background analytics network failures
    });
  }, [pathname, searchParams]);

  return null;
}
