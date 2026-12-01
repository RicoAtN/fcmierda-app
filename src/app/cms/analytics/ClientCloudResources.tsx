"use client";

import React, { useState } from "react";
import { robotoSlab } from "@/lib/fonts";
import type {
  PlatformResourcesSummary,
  ResourceMetricItem,
} from "@/lib/platform-resources";

function getMeterColor(percentage: number): {
  fillHex: string;
  badgeClass: string;
  label: string;
} {
  if (percentage >= 90) {
    return {
      fillHex: "#f43f5e",
      badgeClass: "bg-rose-950/80 border-rose-500/40 text-rose-300",
      label: "Critical",
    };
  }
  if (percentage >= 70) {
    return {
      fillHex: "#f59e0b",
      badgeClass: "bg-amber-950/80 border-amber-500/40 text-amber-300",
      label: "Warning",
    };
  }
  return {
    fillHex: "#10b981",
    badgeClass: "bg-emerald-950/80 border-emerald-500/40 text-emerald-300",
    label: "Healthy",
  };
}

function formatResetDate(iso: string | null): string {
  if (!iso) return "1st of the month (00:00 UTC)";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDeployTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ResourceMeterCard({ item }: { item: ResourceMetricItem }) {
  const color = getMeterColor(item.percentage);
  const clampedValue = Math.min(100, Math.max(0, item.percentage));

  return (
    <div className="p-4 rounded-xl bg-gray-900/75 border border-gray-800 hover:border-gray-700 transition-colors space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold text-white truncate">
            {item.label}
          </div>
          <div className="text-xs font-mono text-gray-300 mt-0.5">
            <strong className="text-white">{item.usedFormatted}</strong>{" "}
            <span className="text-gray-500">/ {item.limitFormatted}</span>
          </div>
        </div>
        <span
          className={`shrink-0 px-2 py-0.5 rounded-full border text-[11px] font-mono font-bold ${color.badgeClass}`}
        >
          {item.percentage.toFixed(1)}%
        </span>
      </div>

      <progress
        className="resource-meter"
        value={clampedValue}
        max={100}
        aria-label={`${item.label}: ${item.usedFormatted} of ${item.limitFormatted} (${item.percentage.toFixed(1)}%)`}
        style={{ "--progress-bar-fill": color.fillHex } as React.CSSProperties}
      />

      {item.note && (
        <p className="text-[11px] text-gray-400 leading-snug">{item.note}</p>
      )}
    </div>
  );
}

interface ClientCloudResourcesProps {
  initialResources: PlatformResourcesSummary;
}

export default function ClientCloudResources({
  initialResources,
}: ClientCloudResourcesProps) {
  const [data, setData] = useState<PlatformResourcesSummary>(initialResources);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("");

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const res = await fetch("/api/cms/resources", { cache: "no-store" });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      const fresh = (await res.json()) as PlatformResourcesSummary;
      setData(fresh);
      setStatusMessage(
        `Live data refreshed at ${formatTimestamp(fresh.fetchedAt)}`
      );
    } catch (err) {
      setRefreshError(
        err instanceof Error
          ? err.message
          : "Could not fetch live resource metrics."
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  const { neon, vercel } = data;
  const highestNeonPct = Math.max(...neon.metrics.map((m) => m.percentage), 0);
  const highestVercelPct = Math.max(
    ...vercel.metrics.map((m) => m.percentage),
    0
  );
  const overallHighest = Math.max(highestNeonPct, highestVercelPct);
  const overallStatus = getMeterColor(overallHighest);

  return (
    <div className="w-full flex flex-col gap-6 animate-fade-in">
      {/* Top Header & Live Refresh Controls */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gray-950/85 border border-gray-800 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              className={`text-lg sm:text-xl font-bold text-white ${robotoSlab.className}`}
            >
              Neon Database &amp; Vercel Free Tier Monitor
            </h2>
            <span
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wider ${overallStatus.badgeClass}`}
            >
              {overallStatus.label} · Max {overallHighest.toFixed(1)}%
            </span>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Live overview of your Neon PostgreSQL and Vercel Hobby limits. Last fetched at{" "}
            <span className="font-mono text-gray-200">
              {formatTimestamp(data.fetchedAt)}
            </span>
            .
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-lg shadow-cyan-950/50 transition-all cursor-pointer"
          >
            <span className={isRefreshing ? "animate-spin inline-block" : ""}>
              🔄
            </span>
            <span>{isRefreshing ? "Refreshing..." : "Live Refresh"}</span>
          </button>
        </div>
      </div>

      {/* Screen-reader polite status announcement (no focus stealing) */}
      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      {refreshError && (
        <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-3">
          <span>⚠️ Refresh failed: {refreshError}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 1: NEON POSTGRESQL RESOURCES                                */}
      {/* =================================================================== */}
      <section className="p-5 sm:p-6 rounded-2xl bg-gray-950/85 border border-emerald-500/30 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xl shrink-0">
              🐘
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  className={`text-base sm:text-lg font-bold text-white ${robotoSlab.className}`}
                >
                  Neon PostgreSQL — {neon.projectName}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                  {neon.plan === "free" ? "Free Tier ($0 cap)" : neon.plan}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                {neon.region ? `${neon.region}` : "AWS EU Central 1"}
                {neon.pgVersion ? ` · Postgres ${neon.pgVersion}` : ""} ·
                Monthly reset: {formatResetDate(neon.billingResetAt)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-bold ${
                neon.dbOnline
                  ? "bg-emerald-950/70 border-emerald-500/40 text-emerald-300"
                  : "bg-rose-950/70 border-rose-500/40 text-rose-300"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  neon.dbOnline ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                }`}
              />
              {neon.dbOnline
                ? `Online (${neon.dbLatencyMs ?? "-"} ms)`
                : "Offline / Blocked"}
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold ${
                neon.circuitState === "CLOSED"
                  ? "bg-gray-900 border-gray-700 text-gray-300"
                  : "bg-amber-950/70 border-amber-500/40 text-amber-300"
              }`}
            >
              Circuit: {neon.circuitState}
            </span>
            <a
              href="https://console.neon.tech"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 font-semibold transition-colors"
            >
              Neon Console ↗
            </a>
          </div>
        </div>

        {/* Custom Quota Warning if ever present */}
        {neon.customQuotaWarning && (
          <div className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs leading-relaxed">
            ⚠️ {neon.customQuotaWarning}
          </div>
        )}

        {/* Base64 photo notice */}
        {neon.base64PhotoCount > 0 && (
          <div className="p-3.5 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-cyan-200 text-xs leading-relaxed">
            ℹ️ There are still{" "}
            <strong>{neon.base64PhotoCount} player photos</strong> stored as base64 in PostgreSQL. Thanks to CDN caching on{" "}
            <code className="text-cyan-100">/api/player-photo</code> and the fix in{" "}
            <code className="text-cyan-100">/api/player-statistics</code>, they consume negligible Neon data transfer.
          </div>
        )}

        {/* Neon API Setup Notice if NEON_API_KEY is not set */}
        {!neon.apiConnected && (
          <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 space-y-1.5">
            <div className="font-bold text-amber-300">
              🔑 Connect Live Compute &amp; Network Transfer (NEON_API_KEY)
            </div>
            <p className="text-amber-100/90 leading-relaxed">
              {neon.apiError
                ? `Neon API error: ${neon.apiError}. `
                : "Add a Neon API key as environment variable "}
              <code className="px-1.5 py-0.5 rounded bg-black/50 text-emerald-300 font-mono">
                NEON_API_KEY
              </code>{" "}
              (in Vercel Settings → Environment Variables and/or{" "}
              <code className="px-1.5 py-0.5 rounded bg-black/50 text-emerald-300 font-mono">
                .env.local
              </code>
              ) to monitor live Compute CU-hrs, Network Transfer GB, and Endpoint limits. Direct SQL storage monitoring below works out of the box.
            </p>
          </div>
        )}

        {/* Neon Usage Meters */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {neon.metrics.map((item) => (
            <ResourceMeterCard key={item.key} item={item} />
          ))}
        </div>

        {/* Endpoints & Top Postgres Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {/* Compute Endpoints */}
          <div className="p-4 rounded-xl bg-gray-900/50 border border-gray-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                ⚡ Compute Endpoints &amp; 0.25 CU Cap
              </h4>
              <span className="text-[11px] font-mono text-gray-400">
                {neon.endpoints.length} endpoints
              </span>
            </div>

            {neon.endpoints.length > 0 ? (
              <div className="space-y-2">
                {neon.endpoints.map((ep) => (
                  <div
                    key={ep.id}
                    className="p-2.5 rounded-lg bg-black/40 border border-gray-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-gray-200 font-semibold truncate">
                        {ep.id}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        Scale: {ep.minCu}–{ep.maxCu} CU · Auto-suspend:{" "}
                        {ep.suspendTimeoutSeconds}s
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          ep.maxCu <= 0.25
                            ? "bg-emerald-950/80 border border-emerald-500/40 text-emerald-300"
                            : "bg-amber-950/80 border border-amber-500/40 text-amber-300"
                        }`}
                      >
                        {ep.maxCu <= 0.25 ? "0.25 CU Lock" : `${ep.maxCu} CU Max`}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 text-[10px] font-mono">
                        {ep.disabled ? "disabled" : ep.state}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-400">
                Configure <code className="text-gray-300">NEON_API_KEY</code> to display live compute endpoints and CU caps.
              </p>
            )}
          </div>

          {/* Live Postgres Table Sizes */}
          <div className="p-4 rounded-xl bg-gray-900/50 border border-gray-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-400">
                🗄️ Largest PostgreSQL Tables (Live)
              </h4>
              <span className="text-[11px] font-mono text-gray-400">
                Total: {neon.pgDatabaseFormatted}
              </span>
            </div>

            {neon.topTables.length > 0 ? (
              <div className="space-y-1.5">
                {neon.topTables.slice(0, 6).map((tbl) => (
                  <div
                    key={tbl.tableName}
                    className="px-2.5 py-2 rounded-lg bg-black/40 border border-gray-800/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono text-gray-200 truncate">
                        {tbl.tableName}
                      </span>
                      <span className="text-[10px] text-gray-500 font-mono shrink-0">
                        ~{tbl.rowEstimate} rows
                      </span>
                    </div>
                    <span className="font-mono font-bold text-cyan-300 shrink-0">
                      {tbl.sizeFormatted}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-400">
                No table statistics available.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* SECTION 2: VERCEL HOSTING & BLOB RESOURCES                          */}
      {/* =================================================================== */}
      <section className="p-5 sm:p-6 rounded-2xl bg-gray-950/85 border border-cyan-500/30 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-xl shrink-0">
              ▲
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  className={`text-base sm:text-lg font-bold text-white ${robotoSlab.className}`}
                >
                  Vercel Hosting &amp; Blob Storage
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold uppercase tracking-wider">
                  {vercel.plan}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Period: {vercel.billingPeriodLabel} · Project:{" "}
                <span className="font-mono text-gray-300">fcmierda-app</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold ${
                vercel.blobConnected
                  ? "bg-emerald-950/70 border-emerald-500/40 text-emerald-300"
                  : "bg-gray-900 border-gray-700 text-gray-400"
              }`}
            >
              Blob: {vercel.blobConnected ? `${vercel.blobFileCount} files` : "Not connected"}
            </span>
            <a
              href="https://vercel.com/dashboard/usage"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 font-semibold transition-colors"
            >
              Vercel Usage ↗
            </a>
          </div>
        </div>

        {/* Vercel API Token Setup Notice if VERCEL_API_TOKEN is not yet configured */}
        {!vercel.apiConnected && (
          <div className="p-4 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-xs text-cyan-100 space-y-1.5">
            <div className="font-bold text-cyan-300">
              🔑 Connect Live Vercel Bandwidth, Functions &amp; Deployments (VERCEL_API_TOKEN)
            </div>
            <p className="text-cyan-100/90 leading-relaxed">
              {vercel.apiError
                ? `Vercel API notice: ${vercel.apiError}. `
                : "Vercel Blob Storage is already connected live. For live Fast Data Transfer (100 GB), Function Invocations (1M), Fluid CPU, and recent deployments: create a token at "}
              <a
                href="https://vercel.com/account/tokens"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-white font-semibold hover:text-cyan-200"
              >
                vercel.com/account/tokens
              </a>{" "}
              and add{" "}
              <code className="px-1.5 py-0.5 rounded bg-black/50 text-cyan-300 font-mono">
                VERCEL_API_TOKEN
              </code>{" "}
              to your Vercel Environment Variables (and locally in{" "}
              <code className="px-1.5 py-0.5 rounded bg-black/50 text-cyan-300 font-mono">
                .env.local
              </code>
              ).
            </p>
          </div>
        )}

        {/* Vercel Usage Meters (Blob + Live Billing Charges) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {vercel.metrics.map((item) => (
            <ResourceMeterCard key={item.key} item={item} />
          ))}
        </div>

        {/* Recent Deployments (when VERCEL_API_TOKEN is connected) */}
        {vercel.recentDeployments.length > 0 && (
          <div className="p-4 rounded-xl bg-gray-900/50 border border-gray-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-400">
                🚀 Recent Vercel Deployments
              </h4>
              <span className="text-[11px] font-mono text-gray-400">
                Latest {vercel.recentDeployments.length}
              </span>
            </div>

            <div className="space-y-2">
              {vercel.recentDeployments.map((dep) => {
                const isReady = dep.state.toUpperCase() === "READY";
                const isErr = dep.state.toUpperCase() === "ERROR";
                return (
                  <div
                    key={dep.uid}
                    className="p-2.5 rounded-lg bg-black/40 border border-gray-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isReady
                            ? "bg-emerald-400"
                            : isErr
                            ? "bg-rose-400"
                            : "bg-amber-400 animate-pulse"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-gray-200 font-semibold truncate max-w-md">
                          {dep.commitMessage}
                        </div>
                        <div className="text-[11px] text-gray-400 font-mono">
                          {dep.branch} · {dep.target} ·{" "}
                          {formatDeployTime(dep.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isReady
                            ? "bg-emerald-950/80 border border-emerald-500/40 text-emerald-300"
                            : isErr
                            ? "bg-rose-950/80 border border-rose-500/40 text-rose-300"
                            : "bg-amber-950/80 border border-amber-500/40 text-amber-300"
                        }`}
                      >
                        {dep.state}
                      </span>
                      {dep.url && (
                        <a
                          href={dep.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-cyan-400 hover:text-cyan-300 font-semibold"
                        >
                          ↗
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
