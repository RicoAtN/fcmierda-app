"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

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

export default function PageViewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;

    // Build full path representation with query string
    const query = searchParams?.toString();
    const currentKey = query ? `${pathname}?${query}` : pathname;

    // Avoid double counting same exact path on re-renders
    if (lastTrackedRef.current === currentKey) return;
    lastTrackedRef.current = currentKey;

    const sessionId = getOrCreateSessionId();
    const payload = {
      path: pathname,
      search: query || "",
      referrer: typeof document !== "undefined" ? document.referrer || "direct" : "direct",
      sessionId,
    };

    const endpoint = "/api/analytics/track";

    // Use navigator.sendBeacon for fast, non-blocking delivery
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      try {
        const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
        const sent = navigator.sendBeacon(endpoint, blob);
        if (sent) return;
      } catch {
        // Fall back to fetch below
      }
    }

    // Fallback using background fetch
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

