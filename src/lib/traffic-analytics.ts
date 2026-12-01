import { sql } from "@/lib/db";

export interface PageStatItem {
  path: string;
  label: string;
  icon: string;
  views: number;
  uniqueSessions: number;
  percentage: number;
}

export interface DayTrafficItem {
  dateKey: string; // e.g. "2026-10-28"
  dateLabel: string; // e.g. "28 Oct"
  dayName: string; // e.g. "Wed"
  views: number;
  sessions: number;
  hasPushAlert: boolean;
  pushAlertTitle?: string;
}

export interface TrafficBreakdownItem {
  name: string;
  count: number;
  percentage: number;
  icon?: string;
}

export interface TrafficPeriodData {
  totalViews: number;
  uniqueSessions: number;
  pushVisits: number;
  mobilePercentage: number;
  topPages: PageStatItem[];
  devices: TrafficBreakdownItem[];
  browsers: TrafficBreakdownItem[];
  referrers: TrafficBreakdownItem[];
}

export interface TrafficAnalyticsSummary {
  today: TrafficPeriodData;
  sevenDays: TrafficPeriodData;
  thirtyDays: TrafficPeriodData;
  allTime: TrafficPeriodData;
  dailyTimeline: DayTrafficItem[];
  pushBroadcasts: {
    id: number;
    title: string;
    body?: string;
    url?: string;
    recipients: number;
    admin: string;
    timestamp: string;
  }[];
  totalSubscribers: number;
}

const PAGE_METADATA: Record<string, { label: string; icon: string }> = {
  "/": { label: "Home / Club Intro", icon: "🏠" },
  "/fixtures": { label: "Fixtures / Matchday", icon: "📅" },
  "/results": { label: "Results & Match Recaps", icon: "⚽" },
  "/team": { label: "Squad & Player Profiles", icon: "👥" },
  "/statistics": { label: "Player Stats & Standings", icon: "📊" },
  "/guide": { label: "Website Guide & Tutorial", icon: "📖" },
  "/rules": { label: "Rules & Fine Pot", icon: "📜" },
  "/cms": { label: "CMS Management Hub", icon: "🎛️" },
  "/cms/nextgamedetails": { label: "CMS: Next Match & Fixtures", icon: "📅" },
  "/cms/postmatchresult": { label: "CMS: Post Match Results", icon: "⚽" },
  "/cms/nextgameplayeravailability": { label: "CMS: Attendance Tracker", icon: "📋" },
  "/cms/teammanagement": { label: "CMS: Squad Management", icon: "👥" },
  "/cms/competition": { label: "CMS: Competitions & Standings", icon: "🏆" },
  "/cms/sponsors": { label: "CMS: Sponsors & Partners", icon: "🤝" },
  "/cms/analytics": { label: "CMS: Analytics & Logs", icon: "📈" },
};

function getPageMeta(path: string): { label: string; icon: string } {
  if (PAGE_METADATA[path]) return PAGE_METADATA[path];
  if (path.startsWith("/team")) return { label: "Player Profile Detail", icon: "👤" };
  if (path.startsWith("/results")) return { label: "Match Recap Detail", icon: "⚽" };
  if (path.startsWith("/cms")) return { label: `CMS: ${path.replace("/cms/", "")}`, icon: "⚙️" };
  return { label: path, icon: "📄" };
}

type PeriodKey = "today" | "7d" | "30d" | "all";

export async function getTrafficAnalytics(): Promise<TrafficAnalyticsSummary> {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

    // Aggregate directly in Postgres instead of downloading the entire page_views table 4x over network egress
    const [
      totalsRows,
      topPagesRows,
      devicesRows,
      browsersRows,
      referrersRows,
      dailyTrendRows,
      pushBroadcastLogs,
      subscribersCountRes,
    ] = await Promise.all([
      sql<{
        period: PeriodKey;
        total_views: number;
        unique_sessions: number;
        push_visits: number;
        mobile_count: number;
      }[]>`
        WITH public_views AS (
          SELECT created_at, session_id, LOWER(COALESCE(device_type, 'desktop')) AS dev, COALESCE(referrer, 'Direct / Bookmarks') AS ref
          FROM page_views
          WHERE COALESCE(is_admin, false) = false
        )
        SELECT 'today' AS period,
          COUNT(*)::int AS total_views,
          COUNT(DISTINCT session_id)::int AS unique_sessions,
          COUNT(*) FILTER (WHERE ref = 'Push Notification')::int AS push_visits,
          COUNT(*) FILTER (WHERE dev IN ('mobile', 'tablet'))::int AS mobile_count
        FROM public_views WHERE created_at >= ${startOfToday}::timestamptz
        UNION ALL
        SELECT '7d' AS period,
          COUNT(*)::int,
          COUNT(DISTINCT session_id)::int,
          COUNT(*) FILTER (WHERE ref = 'Push Notification')::int,
          COUNT(*) FILTER (WHERE dev IN ('mobile', 'tablet'))::int
        FROM public_views WHERE created_at >= ${sevenDaysAgo}::timestamptz
        UNION ALL
        SELECT '30d' AS period,
          COUNT(*)::int,
          COUNT(DISTINCT session_id)::int,
          COUNT(*) FILTER (WHERE ref = 'Push Notification')::int,
          COUNT(*) FILTER (WHERE dev IN ('mobile', 'tablet'))::int
        FROM public_views WHERE created_at >= ${thirtyDaysAgo}::timestamptz
        UNION ALL
        SELECT 'all' AS period,
          COUNT(*)::int,
          COUNT(DISTINCT session_id)::int,
          COUNT(*) FILTER (WHERE ref = 'Push Notification')::int,
          COUNT(*) FILTER (WHERE dev IN ('mobile', 'tablet'))::int
        FROM public_views
      `,
      sql<{ period: PeriodKey; path: string; views: number; sessions: number }[]>`
        WITH base AS (
          SELECT COALESCE(path, '/') AS path, session_id, created_at
          FROM page_views
          WHERE COALESCE(is_admin, false) = false
        )
        (SELECT 'today' AS period, path, COUNT(*)::int AS views, COUNT(DISTINCT session_id)::int AS sessions FROM base WHERE created_at >= ${startOfToday}::timestamptz GROUP BY path ORDER BY views DESC LIMIT 8)
        UNION ALL
        (SELECT '7d' AS period, path, COUNT(*)::int AS views, COUNT(DISTINCT session_id)::int AS sessions FROM base WHERE created_at >= ${sevenDaysAgo}::timestamptz GROUP BY path ORDER BY views DESC LIMIT 8)
        UNION ALL
        (SELECT '30d' AS period, path, COUNT(*)::int AS views, COUNT(DISTINCT session_id)::int AS sessions FROM base WHERE created_at >= ${thirtyDaysAgo}::timestamptz GROUP BY path ORDER BY views DESC LIMIT 8)
        UNION ALL
        (SELECT 'all' AS period, path, COUNT(*)::int AS views, COUNT(DISTINCT session_id)::int AS sessions FROM base GROUP BY path ORDER BY views DESC LIMIT 8)
      `,
      sql<{ period: PeriodKey; dev: string; cnt: number }[]>`
        WITH base AS (
          SELECT LOWER(COALESCE(device_type, 'desktop')) AS dev, created_at
          FROM page_views
          WHERE COALESCE(is_admin, false) = false
        )
        SELECT 'today' AS period, dev, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${startOfToday}::timestamptz GROUP BY dev
        UNION ALL
        SELECT '7d' AS period, dev, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${sevenDaysAgo}::timestamptz GROUP BY dev
        UNION ALL
        SELECT '30d' AS period, dev, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${thirtyDaysAgo}::timestamptz GROUP BY dev
        UNION ALL
        SELECT 'all' AS period, dev, COUNT(*)::int AS cnt FROM base GROUP BY dev
      `,
      sql<{ period: PeriodKey; br: string; cnt: number }[]>`
        WITH base AS (
          SELECT COALESCE(browser, 'Other') AS br, created_at
          FROM page_views
          WHERE COALESCE(is_admin, false) = false
        )
        (SELECT 'today' AS period, br, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${startOfToday}::timestamptz GROUP BY br ORDER BY cnt DESC LIMIT 5)
        UNION ALL
        (SELECT '7d' AS period, br, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${sevenDaysAgo}::timestamptz GROUP BY br ORDER BY cnt DESC LIMIT 5)
        UNION ALL
        (SELECT '30d' AS period, br, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${thirtyDaysAgo}::timestamptz GROUP BY br ORDER BY cnt DESC LIMIT 5)
        UNION ALL
        (SELECT 'all' AS period, br, COUNT(*)::int AS cnt FROM base GROUP BY br ORDER BY cnt DESC LIMIT 5)
      `,
      sql<{ period: PeriodKey; ref: string; cnt: number }[]>`
        WITH base AS (
          SELECT COALESCE(referrer, 'Direct / Bookmarks') AS ref, created_at
          FROM page_views
          WHERE COALESCE(is_admin, false) = false
        )
        (SELECT 'today' AS period, ref, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${startOfToday}::timestamptz GROUP BY ref ORDER BY cnt DESC LIMIT 5)
        UNION ALL
        (SELECT '7d' AS period, ref, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${sevenDaysAgo}::timestamptz GROUP BY ref ORDER BY cnt DESC LIMIT 5)
        UNION ALL
        (SELECT '30d' AS period, ref, COUNT(*)::int AS cnt FROM base WHERE created_at >= ${thirtyDaysAgo}::timestamptz GROUP BY ref ORDER BY cnt DESC LIMIT 5)
        UNION ALL
        (SELECT 'all' AS period, ref, COUNT(*)::int AS cnt FROM base GROUP BY ref ORDER BY cnt DESC LIMIT 5)
      `,
      sql<{ day_key: string; views: number; sessions: number }[]>`
        SELECT 
          to_char(created_at AT TIME ZONE 'Europe/Amsterdam', 'YYYY-MM-DD') as day_key,
          count(*)::int as views,
          count(DISTINCT session_id)::int as sessions
        FROM page_views
        WHERE created_at >= ${fourteenDaysAgo}::timestamptz
          AND COALESCE(is_admin, false) = false
        GROUP BY day_key
        ORDER BY day_key ASC
      `,
      sql<{
        id: number;
        entity_title: string | null;
        details: any;
        admin_username: string;
        created_at: string | Date;
      }[]>`
        SELECT id, entity_title, details, admin_username, created_at
        FROM cms_activity_logs
        WHERE module = 'push_broadcast'
        ORDER BY created_at DESC
        LIMIT 10
      `,
      sql`SELECT count(*)::int as count FROM push_subscriptions`,
    ]);

    function buildPeriod(period: PeriodKey): TrafficPeriodData {
      const tot = (totalsRows || []).find((r) => r.period === period);
      const totalViews = Number(tot?.total_views || 0);
      const uniqueSessions = Number(tot?.unique_sessions || 0);
      const pushVisits = Number(tot?.push_visits || 0);
      const mobileCount = Number(tot?.mobile_count || 0);

      const topPages: PageStatItem[] = (topPagesRows || [])
        .filter((r) => r.period === period)
        .map((r) => {
          const meta = getPageMeta(r.path);
          const views = Number(r.views || 0);
          return {
            path: r.path,
            label: meta.label,
            icon: meta.icon,
            views,
            uniqueSessions: Number(r.sessions || 0),
            percentage: totalViews > 0 ? Math.round((views / totalViews) * 100) : 0,
          };
        })
        .sort((a, b) => b.views - a.views);

      const devices: TrafficBreakdownItem[] = (devicesRows || [])
        .filter((r) => r.period === period)
        .map((r) => {
          const name = r.dev || "desktop";
          const count = Number(r.cnt || 0);
          const capName = name.charAt(0).toUpperCase() + name.slice(1);
          const icon = name === "mobile" ? "📱" : name === "tablet" ? "📟" : "💻";
          return {
            name: capName,
            count,
            percentage: totalViews > 0 ? Math.round((count / totalViews) * 100) : 0,
            icon,
          };
        })
        .sort((a, b) => b.count - a.count);

      const browsers: TrafficBreakdownItem[] = (browsersRows || [])
        .filter((r) => r.period === period)
        .map((r) => {
          const count = Number(r.cnt || 0);
          return {
            name: r.br,
            count,
            percentage: totalViews > 0 ? Math.round((count / totalViews) * 100) : 0,
          };
        })
        .sort((a, b) => b.count - a.count);

      const referrers: TrafficBreakdownItem[] = (referrersRows || [])
        .filter((r) => r.period === period)
        .map((r) => {
          const count = Number(r.cnt || 0);
          return {
            name: r.ref,
            count,
            percentage: totalViews > 0 ? Math.round((count / totalViews) * 100) : 0,
          };
        })
        .sort((a, b) => b.count - a.count);

      return {
        totalViews,
        uniqueSessions,
        pushVisits,
        mobilePercentage: totalViews > 0 ? Math.round((mobileCount / totalViews) * 100) : 0,
        topPages,
        devices,
        browsers,
        referrers,
      };
    }

    const dailyMap = new Map<string, { views: number; sessions: number }>();
    for (const r of dailyTrendRows || []) {
      dailyMap.set(r.day_key, { views: Number(r.views), sessions: Number(r.sessions) });
    }

    const pushDateMap = new Map<string, string>();
    const formattedPushBroadcasts = (pushBroadcastLogs || []).map((log) => {
      const d = new Date(log.created_at);
      const dayKey = d.toISOString().split("T")[0];
      const title = log.entity_title || log.details?.title || "Match Alert";
      pushDateMap.set(dayKey, title);

      return {
        id: log.id,
        title,
        body: log.details?.body || "",
        url: log.details?.url || "",
        recipients: Number(log.details?.recipients_sent || 0),
        admin: log.admin_username,
        timestamp: d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
      };
    });

    const dailyTimeline: DayTrafficItem[] = [];
    for (let i = 13; i >= 0; i--) {
      const targetDate = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const dayKey = targetDate.toISOString().split("T")[0];
      const dateLabel = targetDate.toLocaleDateString("en-US", { day: "numeric", month: "short" });
      const dayName = targetDate.toLocaleDateString("en-US", { weekday: "short" });

      const entry = dailyMap.get(dayKey) || { views: 0, sessions: 0 };
      const hasPush = pushDateMap.has(dayKey);

      dailyTimeline.push({
        dateKey: dayKey,
        dateLabel,
        dayName,
        views: entry.views,
        sessions: entry.sessions,
        hasPushAlert: hasPush,
        pushAlertTitle: pushDateMap.get(dayKey),
      });
    }

    return {
      today: buildPeriod("today"),
      sevenDays: buildPeriod("7d"),
      thirtyDays: buildPeriod("30d"),
      allTime: buildPeriod("all"),
      dailyTimeline,
      pushBroadcasts: formattedPushBroadcasts,
      totalSubscribers: subscribersCountRes[0]?.count || 0,
    };
  } catch (error) {
    console.error("Failed to load traffic analytics:", error);
    const emptyPeriod: TrafficPeriodData = {
      totalViews: 0,
      uniqueSessions: 0,
      pushVisits: 0,
      mobilePercentage: 0,
      topPages: [],
      devices: [],
      browsers: [],
      referrers: [],
    };
    return {
      today: emptyPeriod,
      sevenDays: emptyPeriod,
      thirtyDays: emptyPeriod,
      allTime: emptyPeriod,
      dailyTimeline: [],
      pushBroadcasts: [],
      totalSubscribers: 0,
    };
  }
}
