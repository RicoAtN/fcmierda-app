import { sql, circuitBreaker, CircuitState } from "@/lib/db";
import { list as listBlobs } from "@vercel/blob";

export interface ResourceMetricItem {
  key: string;
  label: string;
  used: number;
  limit: number;
  unit: string;
  usedFormatted: string;
  limitFormatted: string;
  percentage: number;
  note?: string;
}

export interface NeonEndpointInfo {
  id: string;
  type: string;
  state: string;
  minCu: number;
  maxCu: number;
  suspendTimeoutSeconds: number;
  disabled: boolean;
}

export interface PostgresTableSize {
  tableName: string;
  sizeBytes: number;
  sizeFormatted: string;
  rowEstimate: number;
}

export interface NeonResourceSummary {
  apiConnected: boolean;
  apiError?: string;
  projectName: string;
  projectId: string | null;
  plan: string;
  region: string | null;
  pgVersion: number | null;
  billingResetAt: string | null;
  metrics: ResourceMetricItem[];
  activeHours: number | null;
  endpoints: NeonEndpointInfo[];
  customQuotaWarning: string | null;
  // Direct Postgres telemetry (works even without NEON_API_KEY)
  dbOnline: boolean;
  dbLatencyMs: number | null;
  circuitState: CircuitState;
  pgDatabaseBytes: number | null;
  pgDatabaseFormatted: string;
  base64PhotoCount: number;
  topTables: PostgresTableSize[];
}

export interface VercelDeploymentInfo {
  uid: string;
  name: string;
  url: string;
  state: string;
  target: string;
  createdAt: number;
  commitMessage: string;
  branch: string;
}

export interface VercelResourceSummary {
  apiConnected: boolean;
  apiError?: string;
  plan: string;
  teamId: string;
  projectId: string;
  billingPeriodLabel: string;
  metrics: ResourceMetricItem[];
  blobConnected: boolean;
  blobError?: string;
  blobFileCount: number;
  blobBytes: number;
  blobFormatted: string;
  blobLimitBytes: number;
  blobPercentage: number;
  recentDeployments: VercelDeploymentInfo[];
}

export interface PlatformResourcesSummary {
  fetchedAt: string;
  neon: NeonResourceSummary;
  vercel: VercelResourceSummary;
}

const DEFAULT_VERCEL_TEAM_ID = "team_pQp8rHsbAHabNvvMO9kbKJJi";
const DEFAULT_VERCEL_PROJECT_ID = "prj_jgNskiO0SUBjkR2VQ1Qys5UZfVfk";

// Neon Free Tier limits
const NEON_FREE_COMPUTE_HOURS = 100;
const NEON_FREE_TRANSFER_BYTES = 5_000_000_000; // 5 GB
const NEON_FREE_STORAGE_BYTES = 1_000_000_000; // 1 GB

// Vercel Hobby Free Tier limits
const VERCEL_BLOB_FREE_BYTES = 1_000_000_000; // 1 GB
const VERCEL_HOBBY_LIMITS: Record<string, { label: string; limit: number; unit: string; format: "gb" | "count" | "hours" }> = {
  "fast data transfer": { label: "Fast Data Transfer", limit: 100, unit: "GB", format: "gb" },
  "fast origin transfer": { label: "Fast Origin Transfer", limit: 10, unit: "GB", format: "gb" },
  "edge requests": { label: "Edge Requests", limit: 1_000_000, unit: "req", format: "count" },
  "function invocations": { label: "Function Invocations", limit: 1_000_000, unit: "inv", format: "count" },
  "serverless function execution": { label: "Serverless Execution", limit: 100, unit: "GB-hrs", format: "hours" },
  "fluid active cpu": { label: "Fluid Active CPU", limit: 4, unit: "hrs", format: "hours" },
  "fluid provisioned memory": { label: "Fluid Provisioned Memory", limit: 360, unit: "GB-hrs", format: "hours" },
  "isr reads": { label: "ISR Reads", limit: 1_000_000, unit: "reads", format: "count" },
  "isr writes": { label: "ISR Writes", limit: 200_000, unit: "writes", format: "count" },
  "image optimization - transformations": { label: "Image Transformations", limit: 5_000, unit: "img", format: "count" },
  "source images": { label: "Source Images", limit: 1_000, unit: "img", format: "count" },
  "web analytics events": { label: "Vercel Web Analytics", limit: 50_000, unit: "events", format: "count" },
};

export function formatBytes(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${Math.round(n)} B`;
}

function formatCompactCount(num: number): string {
  const n = Math.max(0, Number(num) || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function clampPct(used: number, limit: number): number {
  if (!limit || limit <= 0) return 0;
  return Math.min(100, Math.max(0, Number(((used / limit) * 100).toFixed(1))));
}

function getNextMonthFirstUtc(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
  return next.toISOString();
}

async function fetchNeonApiMetrics(apiKey: string) {
  const headers = {
    Accept: "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  const base = "https://console.neon.tech/api/v2";

  let detectedPlan = "free";
  let projects: any[] = [];

  try {
    const orgsRes = await fetch(`${base}/users/me/organizations`, { headers, cache: "no-store" });
    if (orgsRes.ok) {
      const orgsJson = await orgsRes.json();
      for (const org of orgsJson.organizations || []) {
        if (org.plan) detectedPlan = String(org.plan);
        const pRes = await fetch(`${base}/projects?org_id=${encodeURIComponent(org.id)}`, {
          headers,
          cache: "no-store",
        });
        if (pRes.ok) {
          const pJson = await pRes.json();
          for (const p of pJson.projects || []) {
            projects.push({ ...p, _orgPlan: org.plan || detectedPlan });
          }
        }
      }
    }
  } catch {
    // fallback to direct /projects
  }

  if (projects.length === 0) {
    const pRes = await fetch(`${base}/projects`, { headers, cache: "no-store" });
    if (!pRes.ok) {
      throw new Error(`Neon API HTTP ${pRes.status}`);
    }
    const pJson = await pRes.json();
    projects = pJson.projects || [];
  }

  const preferredId = process.env.NEON_PROJECT_ID?.trim();
  const target =
    (preferredId && projects.find((p) => p.id === preferredId)) ||
    projects.find((p) => String(p.name || "").toLowerCase().includes("mierda")) ||
    projects[0];

  if (!target) {
    throw new Error("Geen Neon project gevonden voor deze API key.");
  }

  const [projRes, epRes] = await Promise.all([
    fetch(`${base}/projects/${target.id}`, { headers, cache: "no-store" }),
    fetch(`${base}/projects/${target.id}/endpoints`, { headers, cache: "no-store" }),
  ]);

  if (!projRes.ok) {
    throw new Error(`Neon project fetch HTTP ${projRes.status}`);
  }

  const projData = (await projRes.json()).project || target;
  const epsData = epRes.ok ? (await epRes.json()).endpoints || [] : [];

  return {
    project: projData,
    plan: String(target._orgPlan || detectedPlan || "free").toLowerCase(),
    endpoints: epsData as any[],
  };
}

async function fetchDirectPostgresStats() {
  const start = Date.now();
  try {
    const [dbSizeRows, tableRows, base64Rows] = await Promise.all([
      sql<{ db_bytes: string | number }[]>`
        SELECT pg_database_size(current_database())::bigint AS db_bytes
      `,
      sql<{ table_name: string; total_bytes: string | number; row_est: number }[]>`
        SELECT
          relname AS table_name,
          pg_total_relation_size(relid)::bigint AS total_bytes,
          GREATEST(n_live_tup, 0)::int AS row_est
        FROM pg_stat_user_tables
        ORDER BY pg_total_relation_size(relid) DESC
        LIMIT 8
      `,
      sql<{ cnt: number }[]>`
        SELECT COUNT(*)::int AS cnt
        FROM player_statistics
        WHERE LEFT(COALESCE(photo_link, ''), 5) = 'data:'
      `.catch(() => [{ cnt: 0 }]),
    ]);

    const latencyMs = Date.now() - start;
    const pgDatabaseBytes = Number(dbSizeRows[0]?.db_bytes || 0);
    const topTables: PostgresTableSize[] = (tableRows || []).map((r) => {
      const sz = Number(r.total_bytes || 0);
      return {
        tableName: r.table_name,
        sizeBytes: sz,
        sizeFormatted: formatBytes(sz),
        rowEstimate: Number(r.row_est || 0),
      };
    });

    return {
      dbOnline: true,
      dbLatencyMs: latencyMs,
      pgDatabaseBytes,
      base64PhotoCount: Number(base64Rows[0]?.cnt || 0),
      topTables,
    };
  } catch {
    return {
      dbOnline: false,
      dbLatencyMs: null,
      pgDatabaseBytes: null,
      base64PhotoCount: 0,
      topTables: [] as PostgresTableSize[],
    };
  }
}

async function collectNeonResources(): Promise<NeonResourceSummary> {
  const apiKey = process.env.NEON_API_KEY?.trim();
  const [pgStats, apiResult] = await Promise.all([
    fetchDirectPostgresStats(),
    apiKey
      ? fetchNeonApiMetrics(apiKey).catch((err: unknown) => ({
          error: err instanceof Error ? err.message : "Neon API fout",
        }))
      : Promise.resolve(null),
  ]);

  const circuitState = circuitBreaker.getState();

  if (!apiResult || "error" in apiResult) {
    const storageBytes = pgStats.pgDatabaseBytes ?? 0;
    return {
      apiConnected: false,
      apiError: apiResult && "error" in apiResult ? apiResult.error : undefined,
      projectName: "FCMierdaApp",
      projectId: process.env.NEON_PROJECT_ID || null,
      plan: "free",
      region: "aws-eu-central-1",
      pgVersion: null,
      billingResetAt: getNextMonthFirstUtc(),
      metrics: [
        {
          key: "storage",
          label: "Database Storage (Live SQL)",
          used: storageBytes,
          limit: NEON_FREE_STORAGE_BYTES,
          unit: "GB",
          usedFormatted: formatBytes(storageBytes),
          limitFormatted: "1.00 GB",
          percentage: clampPct(storageBytes, NEON_FREE_STORAGE_BYTES),
          note: "Gemeten rechtstreeks via PostgreSQL",
        },
      ],
      activeHours: null,
      endpoints: [],
      customQuotaWarning: null,
      dbOnline: pgStats.dbOnline,
      dbLatencyMs: pgStats.dbLatencyMs,
      circuitState,
      pgDatabaseBytes: pgStats.pgDatabaseBytes,
      pgDatabaseFormatted: pgStats.pgDatabaseBytes !== null ? formatBytes(pgStats.pgDatabaseBytes) : "-",
      base64PhotoCount: pgStats.base64PhotoCount,
      topTables: pgStats.topTables,
    };
  }

  const { project, plan, endpoints } = apiResult;
  const computeHours = Number(project.compute_time_seconds || 0) / 3600;
  const activeHours = Number(project.active_time_seconds || 0) / 3600;
  const transferBytes = Number(project.data_transfer_bytes || 0);
  const storageBytes =
    Number(project.synthetic_storage_size || 0) > 0
      ? Number(project.synthetic_storage_size)
      : pgStats.pgDatabaseBytes ?? 0;

  // Check if any custom API quota is set lower than Free Tier defaults
  const q = project.settings?.quota || {};
  let customQuotaWarning: string | null = null;
  if (
    (Number(q.data_transfer_bytes) > 0 && Number(q.data_transfer_bytes) < NEON_FREE_TRANSFER_BYTES) ||
    (Number(q.compute_time_seconds) > 0 && Number(q.compute_time_seconds) < NEON_FREE_COMPUTE_HOURS * 3600)
  ) {
    customQuotaWarning = `Let op: Er staat een aangepaste API-limiet lager dan de Free Tier actief (${
      q.data_transfer_bytes ? `transfer ${formatBytes(q.data_transfer_bytes)}` : ""
    }${q.compute_time_seconds ? ` compute ${(Number(q.compute_time_seconds) / 3600).toFixed(1)} CU-hrs` : ""}).`;
  }

  const mappedEndpoints: NeonEndpointInfo[] = endpoints.map((ep: any) => ({
    id: String(ep.id),
    type: String(ep.type || "read_write"),
    state: String(ep.current_state || "unknown"),
    minCu: Number(ep.autoscaling_limit_min_cu ?? 0.25),
    maxCu: Number(ep.autoscaling_limit_max_cu ?? 0.25),
    suspendTimeoutSeconds: Number(ep.suspend_timeout_seconds ?? 300),
    disabled: Boolean(ep.disabled),
  }));

  const metrics: ResourceMetricItem[] = [
    {
      key: "compute",
      label: "Compute Time",
      used: computeHours,
      limit: NEON_FREE_COMPUTE_HOURS,
      unit: "CU-hrs",
      usedFormatted: `${computeHours.toFixed(2)} CU-hrs`,
      limitFormatted: `${NEON_FREE_COMPUTE_HOURS} CU-hrs`,
      percentage: clampPct(computeHours, NEON_FREE_COMPUTE_HOURS),
      note: `${activeHours.toFixed(1)} actieve uren deze maand`,
    },
    {
      key: "transfer",
      label: "Network Transfer (Egress)",
      used: transferBytes,
      limit: NEON_FREE_TRANSFER_BYTES,
      unit: "GB",
      usedFormatted: formatBytes(transferBytes),
      limitFormatted: "5.00 GB",
      percentage: clampPct(transferBytes, NEON_FREE_TRANSFER_BYTES),
      note: "Reset op 1e van de maand (00:00 UTC)",
    },
    {
      key: "storage",
      label: "Postgres Storage",
      used: storageBytes,
      limit: NEON_FREE_STORAGE_BYTES,
      unit: "GB",
      usedFormatted: formatBytes(storageBytes),
      limitFormatted: "1.00 GB",
      percentage: clampPct(storageBytes, NEON_FREE_STORAGE_BYTES),
      note: pgStats.pgDatabaseBytes
        ? `Database grootte: ${formatBytes(pgStats.pgDatabaseBytes)}`
        : "Inclusief branches & historie",
    },
  ];

  return {
    apiConnected: true,
    projectName: String(project.name || "FCMierdaApp"),
    projectId: String(project.id),
    plan,
    region: project.region_id ? String(project.region_id) : null,
    pgVersion: project.pg_version ? Number(project.pg_version) : null,
    billingResetAt: project.quota_reset_at || project.consumption_period_end || getNextMonthFirstUtc(),
    metrics,
    activeHours,
    endpoints: mappedEndpoints,
    customQuotaWarning,
    dbOnline: pgStats.dbOnline,
    dbLatencyMs: pgStats.dbLatencyMs,
    circuitState,
    pgDatabaseBytes: pgStats.pgDatabaseBytes,
    pgDatabaseFormatted: pgStats.pgDatabaseBytes !== null ? formatBytes(pgStats.pgDatabaseBytes) : "-",
    base64PhotoCount: pgStats.base64PhotoCount,
    topTables: pgStats.topTables,
  };
}

async function collectVercelBlobStats() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return {
      blobConnected: false,
      blobError: "BLOB_READ_WRITE_TOKEN niet geconfigureerd",
      blobFileCount: 0,
      blobBytes: 0,
    };
  }
  try {
    let cursor: string | undefined;
    let totalBytes = 0;
    let totalCount = 0;
    let guard = 0;

    do {
      const res = await listBlobs({ limit: 250, cursor });
      for (const b of res.blobs) {
        totalBytes += Number(b.size || 0);
        totalCount += 1;
      }
      cursor = res.hasMore ? res.cursor : undefined;
      guard++;
    } while (cursor && guard < 4);

    return {
      blobConnected: true,
      blobFileCount: totalCount,
      blobBytes: totalBytes,
    };
  } catch (err) {
    return {
      blobConnected: false,
      blobError: err instanceof Error ? err.message : "Kon Vercel Blob niet uitlezen",
      blobFileCount: 0,
      blobBytes: 0,
    };
  }
}

async function collectVercelApiStats(token: string, teamId: string, projectId: string) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };

  const now = new Date();
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const fromIso = startOfMonth.toISOString();
  const toIso = now.toISOString();

  const teamQuery = teamId ? `&teamId=${encodeURIComponent(teamId)}` : "";
  const chargesUrl = `https://api.vercel.com/v1/billing/charges?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}${teamQuery}`;
  const deploymentsUrl = `https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=5${teamQuery}`;

  const [chargesRes, depsRes] = await Promise.all([
    fetch(chargesUrl, { headers, cache: "no-store" }),
    fetch(deploymentsUrl, { headers, cache: "no-store" }),
  ]);

  let apiError: string | undefined;
  const serviceTotals = new Map<string, { rawName: string; qty: number; unit: string }>();

  if (chargesRes.ok) {
    const rawText = await chargesRes.text();
    const lines = rawText.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
    for (const line of lines) {
      try {
        const rec = JSON.parse(line);
        const rawName = String(rec.ServiceName || rec.ChargeDescription || "").trim();
        if (!rawName) continue;
        const norm = rawName.toLowerCase();
        const qty = Number(rec.ConsumedQuantity ?? rec.PricingQuantity ?? 0);
        const unit = String(rec.ConsumedUnit || rec.PricingUnit || "").trim();
        const existing = serviceTotals.get(norm) || { rawName, qty: 0, unit };
        existing.qty += Number.isFinite(qty) ? qty : 0;
        if (!existing.unit && unit) existing.unit = unit;
        serviceTotals.set(norm, existing);
      } catch {
        // skip malformed ndjson line
      }
    }
  } else if (chargesRes.status === 401 || chargesRes.status === 403) {
    apiError = `Vercel API token mist rechten (HTTP ${chargesRes.status})`;
  }

  const metrics: ResourceMetricItem[] = [];
  for (const [normKey, cfg] of Object.entries(VERCEL_HOBBY_LIMITS)) {
    // Match exact or substring in returned service names
    let matched: { rawName: string; qty: number; unit: string } | undefined = serviceTotals.get(normKey);
    if (!matched) {
      for (const [k, v] of serviceTotals.entries()) {
        if (k.includes(normKey) || normKey.includes(k)) {
          matched = v;
          break;
        }
      }
    }
    if (!matched) continue;

    let used = matched.qty;
    // Normalize bytes/MB to GB when unit indicates smaller unit
    const uLower = (matched.unit || "").toLowerCase();
    if (cfg.format === "gb") {
      if (uLower === "bytes" || uLower === "b") used = used / 1e9;
      else if (uLower === "mb" || uLower === "megabytes") used = used / 1000;
    } else if (cfg.format === "hours") {
      if (uLower.includes("second") || uLower === "s" || uLower === "gb-s") used = used / 3600;
    }

    const usedFormatted =
      cfg.format === "gb"
        ? `${used.toFixed(2)} ${cfg.unit}`
        : cfg.format === "hours"
        ? `${used.toFixed(2)} ${cfg.unit}`
        : `${formatCompactCount(used)} ${cfg.unit}`;

    const limitFormatted =
      cfg.format === "count" ? `${formatCompactCount(cfg.limit)} ${cfg.unit}` : `${cfg.limit} ${cfg.unit}`;

    metrics.push({
      key: normKey,
      label: cfg.label,
      used,
      limit: cfg.limit,
      unit: cfg.unit,
      usedFormatted,
      limitFormatted,
      percentage: clampPct(used, cfg.limit),
    });
  }

  let recentDeployments: VercelDeploymentInfo[] = [];
  if (depsRes.ok) {
    const depsJson = await depsRes.json();
    recentDeployments = (depsJson.deployments || []).slice(0, 5).map((d: any) => ({
      uid: String(d.uid),
      name: String(d.name || "fcmierda-app"),
      url: d.url ? `https://${d.url}` : "",
      state: String(d.state || d.readyState || "UNKNOWN"),
      target: String(d.target || "preview"),
      createdAt: Number(d.createdAt || d.created || Date.now()),
      commitMessage: String(d.meta?.githubCommitMessage || d.meta?.gitlabCommitMessage || "Deployment"),
      branch: String(d.meta?.githubCommitRef || "main"),
    }));
  } else if (!apiError && (depsRes.status === 401 || depsRes.status === 403)) {
    apiError = `Vercel Deployments API fout (HTTP ${depsRes.status})`;
  }

  return {
    apiConnected: chargesRes.ok || depsRes.ok,
    apiError,
    metrics,
    recentDeployments,
  };
}

async function collectVercelResources(): Promise<VercelResourceSummary> {
  const token = process.env.VERCEL_API_TOKEN?.trim() || process.env.VERCEL_TOKEN?.trim();
  const teamId = process.env.VERCEL_TEAM_ID?.trim() || DEFAULT_VERCEL_TEAM_ID;
  const projectId = process.env.VERCEL_PROJECT_ID?.trim() || DEFAULT_VERCEL_PROJECT_ID;

  const now = new Date();
  const billingPeriodLabel = now.toLocaleDateString("nl-NL", { month: "long", year: "numeric" });

  const [blobStats, apiStats] = await Promise.all([
    collectVercelBlobStats(),
    token
      ? collectVercelApiStats(token, teamId, projectId).catch((err: unknown) => ({
          apiConnected: false,
          apiError: err instanceof Error ? err.message : "Vercel API fout",
          metrics: [] as ResourceMetricItem[],
          recentDeployments: [] as VercelDeploymentInfo[],
        }))
      : Promise.resolve({
          apiConnected: false,
          apiError: undefined,
          metrics: [] as ResourceMetricItem[],
          recentDeployments: [] as VercelDeploymentInfo[],
        }),
  ]);

  const blobMetric: ResourceMetricItem = {
    key: "vercel-blob",
    label: "Vercel Blob Storage",
    used: blobStats.blobBytes,
    limit: VERCEL_BLOB_FREE_BYTES,
    unit: "GB",
    usedFormatted: formatBytes(blobStats.blobBytes),
    limitFormatted: "1.00 GB",
    percentage: clampPct(blobStats.blobBytes, VERCEL_BLOB_FREE_BYTES),
    note: `${blobStats.blobFileCount} opgeslagen media-bestanden (live)`,
  };

  return {
    apiConnected: apiStats.apiConnected,
    apiError: apiStats.apiError,
    plan: "Hobby (Free Tier)",
    teamId,
    projectId,
    billingPeriodLabel,
    metrics: [blobMetric, ...apiStats.metrics],
    blobConnected: blobStats.blobConnected,
    blobError: blobStats.blobError,
    blobFileCount: blobStats.blobFileCount,
    blobBytes: blobStats.blobBytes,
    blobFormatted: formatBytes(blobStats.blobBytes),
    blobLimitBytes: VERCEL_BLOB_FREE_BYTES,
    blobPercentage: clampPct(blobStats.blobBytes, VERCEL_BLOB_FREE_BYTES),
    recentDeployments: apiStats.recentDeployments,
  };
}

export async function getPlatformResources(): Promise<PlatformResourcesSummary> {
  const [neon, vercel] = await Promise.all([
    collectNeonResources(),
    collectVercelResources(),
  ]);

  return {
    fetchedAt: new Date().toISOString(),
    neon,
    vercel,
  };
}

