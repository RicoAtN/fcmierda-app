"use client";

import React, { useState, useRef } from "react";
import { robotoSlab } from "@/lib/fonts";
import Link from "next/link";
import ClientActivityLogs from "./ClientActivityLogs";
import ClientCloudResources from "./ClientCloudResources";
import { CmsActivityLog } from "@/lib/cms-logger";
import {
  TrafficAnalyticsSummary,
  TrafficPeriodData,
} from "@/lib/traffic-analytics";
import type { PlatformResourcesSummary } from "@/lib/platform-resources";


type AdminUser = {
  id: number;
  user_name: string;
};

type PushSubscriber = {
  id: number;
  device_type: string | null;
  user_agent: string | null;
  created_at: string | Date | null;
  endpoint: string;
};

type SystemMetrics = {
  totalMatches: number;
  totalPlayers: number;
  mainPlayers: number;
  totalCompetitions: number;
  totalSponsors: number;
  nextGame: {
    opponent?: string | null;
    date?: string | null;
    kickoff?: string | null;
    location?: string | null;
    competition?: string | null;
  } | null;
};

interface AdminRoleConfig {
  roleTitle: string;
  roleBadge: string;
  badgeStyle: string;
  cardAccent: string;
  avatarStyle: string;
  accessLevel: string;
  focusTags: string[];
  isSuperAdmin?: boolean;
}

const ADMIN_ROLES_DATA: Record<string, AdminRoleConfig> = {
  rico: {
    roleTitle: "Club Owner & Lead Developer",
    roleBadge: "Super Admin",
    badgeStyle: "bg-amber-500/15 border-amber-500/40 text-amber-300",
    cardAccent: "border-amber-500/40 bg-gradient-to-br from-amber-950/20 via-gray-900/80 to-black/60",
    avatarStyle: "bg-amber-500/20 border-amber-500/40 text-amber-300 ring-2 ring-amber-500/20",
    accessLevel: "Full Access & Platform Owner",
    focusTags: ["Platform Architecture", "Database & Security", "Push Broadcasts", "Full CMS Control"],
    isSuperAdmin: true,
  },
  jordy: {
    roleTitle: "Team Captain & Competition Liaison",
    roleBadge: "Captain & Liaison",
    badgeStyle: "bg-cyan-500/15 border-cyan-500/30 text-cyan-300",
    cardAccent: "border-gray-800 hover:border-cyan-500/40",
    avatarStyle: "bg-cyan-500/15 border-cyan-500/30 text-cyan-300 ring-2 ring-cyan-500/20",
    accessLevel: "Captaincy & Organiser Relations",
    focusTags: ["Team Captain", "Competition Organiser Liaison", "League Relations", "Squad Leadership"],
  },
  victor: {
    roleTitle: "Coach & Logistics Coordinator",
    roleBadge: "Coach & Supplier",
    badgeStyle: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
    cardAccent: "border-gray-800 hover:border-emerald-500/40",
    avatarStyle: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300 ring-2 ring-emerald-500/20",
    accessLevel: "Coaching & Logistics Management",
    focusTags: ["Team Coach", "Logistics Supplier", "Matchday Coordinator", "Kit & Equipment"],
  },
  alon: {
    roleTitle: "All-Round Team & Admin Support",
    roleBadge: "All-Round Support",
    badgeStyle: "bg-purple-500/15 border-purple-500/30 text-purple-300",
    cardAccent: "border-gray-800 hover:border-purple-500/40",
    avatarStyle: "bg-purple-500/15 border-purple-500/30 text-purple-300 ring-2 ring-purple-500/20",
    accessLevel: "General Team & Admin Assistance",
    focusTags: ["General Team Assistance", "Matchday Help", "Squad Support", "Admin Backup"],
  },
};

function getAdminConfig(userName: string): AdminRoleConfig {
  const normalized = (userName || "").trim().toLowerCase();
  if (ADMIN_ROLES_DATA[normalized]) {
    return ADMIN_ROLES_DATA[normalized];
  }
  return {
    roleTitle: "Club Administrator",
    roleBadge: "Administrator",
    badgeStyle: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
    cardAccent: "border-gray-800 hover:border-emerald-500/40",
    avatarStyle: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300 ring-2 ring-emerald-500/20",
    accessLevel: "Standard CMS Operations",
    focusTags: ["Matchday Management", "Squad Roster", "Match Results", "Competitions"],
  };
}

function formatDate(dateValue: string | Date | null) {
  if (!dateValue) return "-";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return String(dateValue);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatEndpointService(endpoint: string) {
  if (!endpoint) return "WebPush";
  if (endpoint.includes("fcm.googleapis.com")) return "Google FCM (Chrome/Android)";
  if (endpoint.includes("web.push.apple.com")) return "Apple APNs (iOS/Safari)";
  if (endpoint.includes("mozilla.com")) return "Mozilla AutoPush (Firefox)";
  if (endpoint.includes("microsoft.com")) return "Microsoft WNS (Edge)";
  return "Standard W3C WebPush";
}

interface ClientAnalyticsSectionsProps {
  admins: AdminUser[];
  pushTotal: number;
  deviceBreakdown: { desktop: number; android: number; ios: number; other: number };
  recentSubs: PushSubscriber[];
  metrics: SystemMetrics;
  activityLogs: CmsActivityLog[];
  trafficData: TrafficAnalyticsSummary;
  platformResources: PlatformResourcesSummary;
}

type AnalyticsTab = "traffic" | "notifications" | "logs" | "resources";
type TimeFilter = "today" | "7d" | "30d" | "all";

const TAB_ORDER: AnalyticsTab[] = ["traffic", "notifications", "logs", "resources"];

export default function ClientAnalyticsSections({
  admins,
  pushTotal,
  deviceBreakdown,
  recentSubs,
  metrics,
  activityLogs,
  trafficData,
  platformResources,
}: ClientAnalyticsSectionsProps) {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>("traffic");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("7d");
  const tabRefs = useRef<Record<AnalyticsTab, HTMLButtonElement | null>>({
    traffic: null,
    notifications: null,
    logs: null,
    resources: null,
  });

  const selectTab = (tab: AnalyticsTab, shouldFocus = false) => {
    setActiveTab(tab);
    const el = tabRefs.current[tab];
    if (el) {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (shouldFocus) el.focus();
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, current: AnalyticsTab) => {
    const idx = TAB_ORDER.indexOf(current);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      selectTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length], true);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      selectTab(TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length], true);
    } else if (e.key === "Home") {
      e.preventDefault();
      selectTab(TAB_ORDER[0], true);
    } else if (e.key === "End") {
      e.preventDefault();
      selectTab(TAB_ORDER[TAB_ORDER.length - 1], true);
    }
  };

  const maxCloudUsagePct = Math.max(
    ...platformResources.neon.metrics.map((m) => m.percentage),
    ...platformResources.vercel.metrics.map((m) => m.percentage),
    0
  );

  // Select traffic data based on active period filter
  const currentPeriodData: TrafficPeriodData =
    timeFilter === "today"
      ? trafficData.today
      : timeFilter === "7d"
      ? trafficData.sevenDays
      : timeFilter === "30d"
      ? trafficData.thirtyDays
      : trafficData.allTime;

  // Calculate max views for daily timeline scale
  const maxTimelineViews = Math.max(
    ...trafficData.dailyTimeline.map((d) => d.views),
    5
  );

  return (
    <div className="w-full max-w-5xl flex flex-col gap-6">
      {/* Primary Tab Navigation Capsule */}
      <div className="w-full flex items-center justify-center">
        <div
          role="tablist"
          aria-label="Analytics sections"
          className="flex p-1 rounded-2xl bg-gray-950/90 border border-gray-800 shadow-xl backdrop-blur-md max-w-full overflow-x-auto hide-scrollbar gap-1"
        >
          <button
            ref={(el) => {
              tabRefs.current.traffic = el;
            }}
            id="tab-traffic"
            role="tab"
            type="button"
            aria-selected={activeTab === "traffic"}
            tabIndex={activeTab === "traffic" ? 0 : -1}
            onClick={() => selectTab("traffic")}
            onKeyDown={(e) => handleTabKeyDown(e, "traffic")}
            className={`analytics-tab flex-none flex items-center gap-1.5 px-3 lg:px-3.5 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "traffic"
                ? "bg-emerald-600 text-white shadow-lg shadow-emerald-950/60"
                : "text-gray-400 hover:text-white hover:bg-gray-900/60"
            }`}
          >
            <span className="text-sm">📈</span>
            <span>Website Visitors</span>
            {currentPeriodData.totalViews > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/40 text-[10px] font-mono text-emerald-200">
                {currentPeriodData.totalViews}
              </span>
            )}
          </button>

          <button
            ref={(el) => {
              tabRefs.current.notifications = el;
            }}
            id="tab-notifications"
            role="tab"
            type="button"
            aria-selected={activeTab === "notifications"}
            tabIndex={activeTab === "notifications" ? 0 : -1}
            onClick={() => selectTab("notifications")}
            onKeyDown={(e) => handleTabKeyDown(e, "notifications")}
            className={`analytics-tab flex-none flex items-center gap-1.5 px-3 lg:px-3.5 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "notifications"
                ? "bg-amber-600 text-white shadow-lg shadow-amber-950/60"
                : "text-gray-400 hover:text-white hover:bg-gray-900/60"
            }`}
          >
            <span className="text-sm">🔔</span>
            <span>Notifications &amp; Subscribers</span>
            <span className="px-1.5 py-0.5 rounded-full bg-black/40 text-[10px] font-mono text-amber-200">
              {pushTotal}
            </span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.logs = el;
            }}
            id="tab-logs"
            role="tab"
            type="button"
            aria-selected={activeTab === "logs"}
            tabIndex={activeTab === "logs" ? 0 : -1}
            onClick={() => selectTab("logs")}
            onKeyDown={(e) => handleTabKeyDown(e, "logs")}
            className={`analytics-tab flex-none flex items-center gap-1.5 px-3 lg:px-3.5 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "logs"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-950/60"
                : "text-gray-400 hover:text-white hover:bg-gray-900/60"
            }`}
          >
            <span className="text-sm">📜</span>
            <span>CMS Logs &amp; Admins</span>
            <span className="px-1.5 py-0.5 rounded-full bg-black/40 text-[10px] font-mono text-purple-200">
              {activityLogs.length}
            </span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.resources = el;
            }}
            id="tab-resources"
            role="tab"
            type="button"
            aria-selected={activeTab === "resources"}
            tabIndex={activeTab === "resources" ? 0 : -1}
            onClick={() => selectTab("resources")}
            onKeyDown={(e) => handleTabKeyDown(e, "resources")}
            className={`analytics-tab flex-none flex items-center gap-1.5 px-3 lg:px-3.5 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "resources"
                ? "bg-cyan-600 text-white shadow-lg shadow-cyan-950/60"
                : "text-gray-400 hover:text-white hover:bg-gray-900/60"
            }`}
          >
            <span className="text-sm">☁️</span>
            <span>Cloud &amp; Resources</span>
            <span className="px-1.5 py-0.5 rounded-full bg-black/40 text-[10px] font-mono text-cyan-200">
              {maxCloudUsagePct.toFixed(0)}%
            </span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: WEBSITE VISITORS & TRAFFIC                                         */}
      {/* ========================================================================= */}
      {activeTab === "traffic" && (
        <div role="tabpanel" aria-labelledby="tab-traffic" className="w-full flex flex-col gap-6 animate-fade-in">
          {/* Subheader & Time Horizon Filters */}
          <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h2 className={`text-lg sm:text-xl font-bold text-white ${robotoSlab.className}`}>
                Visitor Traffic &amp; Page Statistics
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Privacy-friendly anonymous telemetry of page views and visited sections.
              </p>
            </div>

            {/* Time Filter Buttons */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-gray-900 border border-gray-800">
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "7d", label: "7 Days" },
                  { id: "30d", label: "30 Days" },
                  { id: "all", label: "All Time" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTimeFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    timeFilter === f.id
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-gray-400 hover:text-white hover:bg-gray-800"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Total Page Views */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/80 border border-emerald-500/30 shadow-lg flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Page Views
                </span>
                <span className="text-lg">👁️</span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-4xl font-black font-mono text-white">
                  {currentPeriodData.totalViews}
                </div>
                <span className="text-[11px] text-gray-400 block mt-1">
                  Total page views in this period
                </span>
              </div>
            </div>

            {/* Unique Sessions */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/80 border border-cyan-500/30 shadow-lg flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-cyan-400">
                  Unique Visitors
                </span>
                <span className="text-lg">👤</span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-4xl font-black font-mono text-white">
                  {currentPeriodData.uniqueSessions}
                </div>
                <span className="text-[11px] text-gray-400 block mt-1">
                  Distinct browser sessions
                </span>
              </div>
            </div>

            {/* Push Notification Referrals */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/80 border border-amber-500/30 shadow-lg flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-amber-400">
                  Via Push Alerts
                </span>
                <span className="text-lg">📲</span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-4xl font-black font-mono text-white">
                  {currentPeriodData.pushVisits}
                </div>
                <span className="text-[11px] text-gray-400 block mt-1">
                  Click-throughs from push alerts
                </span>
              </div>
            </div>

            {/* Mobile Traffic Share */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/80 border border-purple-500/30 shadow-lg flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-purple-400">
                  Mobile Devices
                </span>
                <span className="text-lg">📱</span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-4xl font-black font-mono text-white">
                  {currentPeriodData.mobilePercentage}%
                </div>
                <span className="text-[11px] text-gray-400 block mt-1">
                  Smartphones &amp; tablets share
                </span>
              </div>
            </div>
          </div>

          {/* 14-Day Traffic Timeline & Matchday Broadcast Spikes */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className={`text-base sm:text-lg font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                  <span>📊</span> Visitor Timeline (Last 14 Days)
                </h3>
                <p className="text-xs text-gray-400">
                  Daily views and sessions. Days marked with 🔔 indicate sent push broadcasts.
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs font-semibold">
                <div className="flex items-center gap-1.5 text-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                  <span>Pageviews</span>
                </div>
                <div className="flex items-center gap-1.5 text-cyan-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" />
                  <span>Unique</span>
                </div>
              </div>
            </div>

            {/* Interactive Visual Bar Chart */}
            <div className="pt-4">
              <div className="grid grid-cols-14 gap-1 sm:gap-2 items-end h-44 border-b border-gray-800 pb-2">
                {trafficData.dailyTimeline.map((day) => {
                  const heightPercent = Math.min(
                    100,
                    Math.max(8, Math.round((day.views / maxTimelineViews) * 100))
                  );
                  const isToday =
                    day.dateKey === new Date().toISOString().split("T")[0];

                  return (
                    <div
                      key={day.dateKey}
                      className="group relative flex flex-col items-center justify-end h-full"
                    >
                      {/* Tooltip on hover */}
                      <div className="absolute bottom-full mb-2 hidden group-hover:flex flex-col items-center z-30 pointer-events-none">
                        <div className="bg-gray-900 border border-gray-700 text-white rounded-lg p-2 text-[10px] shadow-2xl whitespace-nowrap space-y-0.5">
                          <div className="font-bold text-emerald-400">
                            {day.dayName} {day.dateLabel}
                          </div>
                          <div>👁️ {day.views} pageviews</div>
                          <div>👤 {day.sessions} unique sessions</div>
                          {day.hasPushAlert && (
                            <div className="text-amber-300 font-semibold pt-0.5 border-t border-gray-800">
                              🔔 {day.pushAlertTitle || "Push alert sent"}
                            </div>
                          )}
                        </div>
                        <div className="w-2 h-2 bg-gray-900 border-b border-r border-gray-700 transform rotate-45 -mt-1" />
                      </div>

                      {/* Push Alert Indicator Pin */}
                      {day.hasPushAlert && (
                        <span
                          className="text-[11px] mb-1 animate-bounce"
                          title={`Push alert: ${day.pushAlertTitle || "Alert"}`}
                        >
                          🔔
                        </span>
                      )}

                      {/* Bar */}
                      <div
                        style={{ height: `${day.views === 0 ? 4 : heightPercent}%` }}
                        className={`w-full max-w-[28px] rounded-t-md transition-all duration-300 cursor-pointer ${
                          day.views === 0
                            ? "bg-gray-800/60"
                            : isToday
                            ? "bg-gradient-to-t from-emerald-600 to-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.4)]"
                            : "bg-emerald-600/80 hover:bg-emerald-500"
                        }`}
                      />

                      {/* Date Label */}
                      <span className="text-[9px] sm:text-[10px] text-gray-400 font-mono mt-2 truncate w-full text-center">
                        {day.dateLabel.split(" ")[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Top Pages Ranking & Device/Browser Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Top Visited Pages (8 Columns) */}
            <div className="lg:col-span-7 p-5 sm:p-6 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-800">
                <div>
                  <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                    <span>🏆</span> Most Popular Pages
                  </h3>
                  <p className="text-xs text-gray-400">Which sections visitors view the most</p>
                </div>
                <span className="text-xs font-mono text-gray-400">
                  {currentPeriodData.topPages.length} active routes
                </span>
              </div>

              {currentPeriodData.topPages.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-400 bg-gray-900/40 rounded-xl border border-gray-800/80">
                  No page views logged in this selected period yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {currentPeriodData.topPages.map((page, idx) => (
                    <div
                      key={page.path}
                      className="p-3 rounded-xl bg-gray-900/60 hover:bg-gray-900 border border-gray-800/80 transition-all space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-md bg-black/60 border border-gray-800 text-center font-bold text-[11px] text-gray-400 shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="text-sm shrink-0">{page.icon}</span>
                          <Link
                            href={page.path}
                            className="font-bold text-white hover:text-emerald-400 truncate hover:underline"
                          >
                            {page.label}
                          </Link>
                          <span className="text-[10px] font-mono text-gray-500 hidden sm:inline">
                            {page.path}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono font-bold text-emerald-400">
                            {page.views} <span className="text-[10px] text-gray-400 font-normal">views</span>
                          </span>
                          <span className="text-xs font-bold text-gray-300 w-10 text-right">
                            {page.percentage}%
                          </span>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${page.percentage}%` }}
                          className="h-full bg-emerald-500 rounded-full"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Devices & Referrers (5 Columns) */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              {/* Device Platforms */}
              <div className="p-5 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-3">
                <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                  <span>📱</span> Devices
                </h3>

                <div className="space-y-2">
                  {currentPeriodData.devices.map((d) => (
                    <div
                      key={d.name}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-gray-900/60 border border-gray-800/80 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span>{d.icon || "💻"}</span>
                        <span className="font-semibold text-white">{d.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-gray-300">{d.count} views</span>
                        <span className="font-bold text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/30 text-[10px]">
                          {d.percentage}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Referrers */}
              <div className="p-5 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-3">
                <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                  <span>🌐</span> Traffic Sources
                </h3>

                <div className="space-y-2">
                  {currentPeriodData.referrers.length === 0 ? (
                    <p className="text-xs text-gray-500 italic p-3 text-center">
                      No referrer data logged.
                    </p>
                  ) : (
                    currentPeriodData.referrers.map((ref) => (
                      <div
                        key={ref.name}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-gray-900/60 border border-gray-800/80 text-xs"
                      >
                        <span className="font-medium text-gray-200 truncate pr-2">
                          {ref.name}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-gray-400">{ref.count}</span>
                          <span className="font-bold text-cyan-400 text-[10px]">
                            {ref.percentage}%
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PUSH NOTIFICATIONS & SUBSCRIBERS                                   */}
      {/* ========================================================================= */}
      {activeTab === "notifications" && (
        <div role="tabpanel" aria-labelledby="tab-notifications" className="w-full flex flex-col gap-6 animate-fade-in">
          {/* Header Card */}
          <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h2 className={`text-lg sm:text-xl font-bold text-white ${robotoSlab.className}`}>
                Web Push Audience &amp; Broadcast Telemetry
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Track subscribed fans and sent matchday push alerts.
              </p>
            </div>

            <Link
              href="/cms/nextgamedetails"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-emerald-950/60 transition-all cursor-pointer"
            >
              <span>📢</span>
              <span>Send New Broadcast →</span>
            </Link>
          </div>

          {/* Audience Breakdown Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-xl bg-gray-950/80 border border-amber-500/40 flex flex-col justify-between">
              <span className="text-xs text-amber-400 font-semibold uppercase tracking-wider">
                Total Subscribers
              </span>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-2xl sm:text-4xl font-black text-white font-mono">
                  {pushTotal}
                </span>
                <span className="text-[11px] text-gray-400 font-medium">Active</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gray-950/80 border border-gray-800 flex flex-col justify-between">
              <span className="text-xs text-gray-400 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                <span>💻</span> Desktop
              </span>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                  {deviceBreakdown.desktop}
                </span>
                <span className="text-[11px] text-gray-400 font-medium">Browsers</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gray-950/80 border border-gray-800 flex flex-col justify-between">
              <span className="text-xs text-gray-400 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                <span>🤖</span> Android
              </span>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                  {deviceBreakdown.android}
                </span>
                <span className="text-[11px] text-gray-400 font-medium">Devices</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gray-950/80 border border-gray-800 flex flex-col justify-between">
              <span className="text-xs text-gray-400 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                <span>🍎</span> Apple iOS
              </span>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                  {deviceBreakdown.ios}
                </span>
                <span className="text-[11px] text-gray-400 font-medium">PWA WebPush</span>
              </div>
            </div>
          </div>

          {/* Broadcasts History */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-800">
              <div>
                <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                  <span>📢</span> Sent Push Broadcast History
                </h3>
                <p className="text-xs text-gray-400">
                  Alerts sent via the CMS or automated voting to subscribed supporters.
                </p>
              </div>
              <span className="text-xs font-mono text-gray-400">
                {trafficData.pushBroadcasts.length} sent alerts
              </span>
            </div>

            {trafficData.pushBroadcasts.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400 bg-gray-900/40 rounded-xl border border-gray-800">
                No push notifications have been broadcast yet.
              </div>
            ) : (
              <div className="space-y-3">
                {trafficData.pushBroadcasts.map((b) => (
                  <div
                    key={b.id}
                    className="p-4 rounded-xl bg-gray-900/60 border border-gray-800 hover:border-amber-500/40 transition-all space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-amber-400 font-bold text-sm">🔔 {b.title}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono">
                          {b.recipients} recipients
                        </span>
                      </div>
                      <span className="text-xs font-mono text-gray-400">{b.timestamp}</span>
                    </div>

                    {b.body && (
                      <p className="text-xs text-gray-300 leading-relaxed bg-black/40 p-2.5 rounded-lg border border-gray-800/80">
                        {b.body}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1">
                      <span>Sent by: <strong className="text-white">{b.admin}</strong></span>
                      {b.url && (
                        <Link href={b.url} className="text-emerald-400 hover:underline">
                          Target: {b.url} →
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Subscribers Registrations Table */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-800">
              <div>
                <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                  <span>📋</span> Recent Subscriber Registrations
                </h3>
                <p className="text-xs text-gray-400">
                  Latest 10 subscribers and their delivery gateway (FCM, Apple APNs, WNS).
                </p>
              </div>
              <span className="text-xs font-mono text-gray-400">
                {recentSubs.length} shown
              </span>
            </div>

            {recentSubs.length === 0 ? (
              <div className="p-6 text-center text-gray-400 text-xs bg-gray-900/40 rounded-xl border border-gray-800">
                No push notification subscribers registered yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-800">
                <table className="w-full text-left text-xs text-gray-300">
                  <thead className="bg-gray-900/90 text-gray-400 uppercase text-[10px] tracking-wider border-b border-gray-800">
                    <tr>
                      <th className="px-3.5 py-3">Platform</th>
                      <th className="px-3.5 py-3">Date &amp; Time</th>
                      <th className="px-3.5 py-3">Push Gateway</th>
                      <th className="px-3.5 py-3">User-Agent</th>
                      <th className="px-3.5 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60 bg-gray-950/40 font-medium">
                    {recentSubs.map((sub) => {
                      const device = (sub.device_type || "desktop").toLowerCase();
                      const icon = device === "android" ? "🤖" : device === "ios" ? "🍎" : "💻";

                      return (
                        <tr key={sub.id} className="hover:bg-gray-900/50 transition-colors">
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 border border-gray-700 text-white font-semibold text-[11px] capitalize">
                              <span>{icon}</span>
                              <span>{sub.device_type || "Desktop"}</span>
                            </span>
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap text-gray-300">
                            {formatDate(sub.created_at)}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap text-gray-400 font-mono text-[11px]">
                            {formatEndpointService(sub.endpoint)}
                          </td>
                          <td
                            className="px-3.5 py-3 text-gray-400 max-w-xs truncate text-[11px]"
                            title={sub.user_agent || ""}
                          >
                            {sub.user_agent || "Standard Browser"}
                          </td>
                          <td className="px-3.5 py-3 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 text-[10px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              <span>Active</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: CMS AUDIT LOGS & ADMINS                                            */}
      {/* ========================================================================= */}
      {activeTab === "logs" && (
        <div role="tabpanel" aria-labelledby="tab-logs" className="w-full flex flex-col gap-6 animate-fade-in">
          {/* Header Card */}
          <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl">
            <h2 className={`text-lg sm:text-xl font-bold text-white ${robotoSlab.className}`}>
              CMS Activity Logs &amp; Admin Roles
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Complete audit trail of changes made by club admins and account permissions.
            </p>
          </div>

          {/* Section: Live Activity Logs */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-800">
              <div>
                <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                  <span>📜</span> CMS Audit Trail
                </h3>
                <p className="text-xs text-gray-400">
                  Track who edited matches, players, competitions, sponsors, or MOTM votes.
                </p>
              </div>
              <span className="text-xs font-mono text-gray-400">
                {activityLogs.length} events
              </span>
            </div>

            <ClientActivityLogs logs={activityLogs} />
          </div>

          {/* Section: Admin Accounts Grid */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-4">
            <div className="pb-3 border-b border-gray-800">
              <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                <span>👥</span> Registered Admins ({admins.length})
              </h3>
              <p className="text-xs text-gray-400">
                Roles, responsibilities, and operational focus within FC Mierda.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {admins.map((admin) => {
                const config = getAdminConfig(admin.user_name);
                const initial = (admin.user_name || "A").charAt(0).toUpperCase();

                return (
                  <div
                    key={admin.id}
                    className={`rounded-2xl p-5 bg-gray-900/60 border ${config.cardAccent} shadow-xl flex flex-col justify-between`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-3.5">
                        <div className="flex items-center gap-3.5">
                          <div
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center text-lg font-black shadow-md border ${config.avatarStyle}`}
                          >
                            {initial}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className={`text-base font-bold text-white ${robotoSlab.className}`}>
                                {admin.user_name}
                              </h4>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/60 border border-gray-700 text-gray-400 font-semibold">
                                #{admin.id}
                              </span>
                            </div>
                            <span className="text-xs font-semibold text-emerald-400 block mt-0.5">
                              {config.roleTitle}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border shrink-0 ${config.badgeStyle}`}
                        >
                          {config.roleBadge}
                        </span>
                      </div>

                      <div className="my-3.5 flex flex-wrap gap-1.5">
                        {config.focusTags.map((tag, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-lg bg-black/50 border border-gray-800 text-[11px] font-medium text-gray-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-800/80 flex items-center justify-between text-[11px] text-gray-400">
                      <span>
                        <strong className="text-gray-300 font-semibold">Scope:</strong>{" "}
                        {config.accessLevel}
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0 text-emerald-400 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>Active</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Admin Management Note */}
            <div className="p-4 rounded-xl bg-gray-900/40 border border-gray-800 flex items-center justify-between text-xs text-gray-300">
              <span>For new admin accounts or role changes, please contact <strong>Rico</strong> directly.</span>
              <span className="px-3 py-1 rounded-full bg-emerald-600 text-white font-bold text-[11px]">
                Super Admin: Rico
              </span>
            </div>
          </div>

          {/* Section: Database & System Metrics */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-950/80 border border-gray-800 shadow-xl space-y-4">
            <div className="pb-3 border-b border-gray-800">
              <h3 className={`text-base font-bold text-white flex items-center gap-2 ${robotoSlab.className}`}>
                <span>⚡</span> Database &amp; Platform Status
              </h3>
              <p className="text-xs text-gray-400">
                Live count of stored records in the PostgreSQL database.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-gray-900/60 border border-gray-800">
                <span className="text-[11px] text-gray-400 uppercase font-semibold">Match Reports</span>
                <span className="text-2xl font-black text-white font-mono block mt-1">{metrics.totalMatches}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-gray-900/60 border border-gray-800">
                <span className="text-[11px] text-gray-400 uppercase font-semibold">Player Profiles</span>
                <span className="text-2xl font-black text-white font-mono block mt-1">{metrics.totalPlayers}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-gray-900/60 border border-gray-800">
                <span className="text-[11px] text-gray-400 uppercase font-semibold">Competitions</span>
                <span className="text-2xl font-black text-white font-mono block mt-1">{metrics.totalCompetitions}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-gray-900/60 border border-gray-800">
                <span className="text-[11px] text-gray-400 uppercase font-semibold">Sponsors</span>
                <span className="text-2xl font-black text-white font-mono block mt-1">{metrics.totalSponsors}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: CLOUD & RESOURCES (NEON POSTGRESQL & VERCEL)                       */}
      {/* ========================================================================= */}
      {activeTab === "resources" && (
        <div role="tabpanel" aria-labelledby="tab-resources" className="w-full">
          <ClientCloudResources initialResources={platformResources} />
        </div>
      )}
    </div>
  );
}
