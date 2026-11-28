"use client";

import React, { useState, useEffect } from "react";
import { syncPushSubscription, getActualPushSubscription } from "@/lib/push-sync";

export default function OpponentNotificationPrompt({
  isSchedulePending = false,
}: {
  isSchedulePending?: boolean;
}) {
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window === "undefined") return;

    // Fast check from localStorage
    const subFlag = localStorage.getItem("fcmierda_push_v2_subscribed") === "true";
    if ("Notification" in window && Notification.permission === "granted" && subFlag) {
      setIsSubscribed(true);
    }

    // Verify true browser state
    if ("Notification" in window && Notification.permission === "granted") {
      getActualPushSubscription().then((sub) => {
        if (sub) {
          setIsSubscribed(true);
        } else {
          syncPushSubscription().then((res) => {
            if (res.isSubscribed) setIsSubscribed(true);
          });
        }
      });
    }
  }, []);

  const handleSubscribe = async () => {
    if (typeof window === "undefined") return;

    const ua = window.navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;

    if (isIOS && !isStandalone) {
      alert(
        "📱 To enable notifications on your iPhone/iPad:\n\n1. Tap the Share button in Safari.\n2. Tap 'Add to Home Screen'.\n3. Open FC Mierda from your Home Screen to activate notifications."
      );
      return;
    }

    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      alert("Push notifications are not supported on this browser.");
      return;
    }

    setLoading(true);
    try {
      const res = await syncPushSubscription({ forceReSubscribe: true });
      if (res.success && res.isSubscribed) {
        setIsSubscribed(true);
      } else if (res.error) {
        alert(res.error);
      }
    } catch (err: any) {
      console.error("Subscription failed:", err);
      alert("Could not enable notifications. Please verify notification permissions in your browser.");
    } finally {
      setLoading(false);
    }
  };

  if (!mounted) {
    return (
      <div className="w-full py-2 px-3 rounded-xl bg-gray-900/60 border border-gray-800/80 text-center text-[11px] text-gray-500 animate-pulse">
        Checking notification status...
      </div>
    );
  }

  if (isSubscribed) {
    return (
      <div className="w-full flex flex-wrap items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-[11px] sm:text-xs text-center shadow-inner">
        <span className="text-emerald-400 font-bold shrink-0">✓ You will get a notification</span>
        <span className="text-gray-300">
          {isSchedulePending
            ? "the moment the next match details are announced."
            : "the moment our opponent is announced."}
        </span>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col items-center justify-center gap-2 p-3 sm:px-4 sm:py-3 rounded-xl bg-gradient-to-r from-amber-950/30 via-gray-900/90 to-amber-950/30 border border-amber-500/30 text-center shadow-sm">
      <div className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 text-center">
        <div className="flex items-center justify-center gap-1.5">
          <span className="text-sm shrink-0">🔔</span>
          <span className="font-bold text-amber-300 text-xs sm:text-sm">Stay tuned!</span>
        </div>
        <span className="text-[11px] sm:text-xs text-gray-300 max-w-md">
          {isSchedulePending
            ? "Set notifications to be alerted the moment the next match details are announced."
            : "Set notifications to be alerted the moment our opponent is announced."}
        </span>
      </div>
      <button
        type="button"
        onClick={handleSubscribe}
        disabled={loading}
        className="px-4 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs transition-all shadow-md hover:shadow-amber-500/20 active:scale-95 cursor-pointer disabled:opacity-50 whitespace-nowrap"
      >
        {loading ? "Activating..." : "Set Notification"}
      </button>
    </div>
  );
}

