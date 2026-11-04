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

// Friendly page labels & icons
const PAGE_METADATA: Record<string, { label: string; icon: string }> = {
  "/": { label: "Home / Club Intro", icon: "🏠" },
  "/fixtures": { label: "Fixtures / Matchday", icon: "📅" },
  "/results": { label: "Results & Match Recaps", icon: "⚽" },
  "/team": { label: "Squad & Player Profiles", icon: "👥" },
  "/statistics": { label: "Player Stats & Standings", icon: "📊" },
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

export async function getTrafficAnalytics(): Promise<TrafficAnalyticsSummary> {
  try {
    // 1. Fetch raw aggregate data for the different time horizons in parallel
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

    const [
      rowsToday,
      rows7d,
      rows30d,
      rowsAll,
      dailyTrendRows,
      pushBroadcastLogs,
      subscribersCountRes,
    ] = await Promise.all([
      // Today
      sql`
        SELECT path, device_type, browser, referrer, session_id, is_admin
        FROM page_views
        WHERE created_at >= ${startOfToday}::timestamptz
      `,
      // 7 Days
      sql`
        SELECT path, device_type, browser, referrer, session_id, is_admin
        FROM page_views
        WHERE created_at >= ${sevenDaysAgo}::timestamptz
      `,
      // 30 Days
      sql`
        SELECT path, device_type, browser, referrer, session_id, is_admin
        FROM page_views
        WHERE created_at >= ${thirtyDaysAgo}::timestamptz
      `,
      // All Time
      sql`
        SELECT path, device_type, browser, referrer, session_id, is_admin
        FROM page_views
      `,
      // 14-day daily counts
      sql<{ day_key: string; views: number; sessions: number }[]>`
        SELECT 
          to_char(created_at AT TIME ZONE 'Europe/Amsterdam', 'YYYY-MM-DD') as day_key,
          count(*)::int as views,
          count(DISTINCT session_id)::int as sessions
        FROM page_views
        WHERE created_at >= ${fourteenDaysAgo}::timestamptz
        GROUP BY day_key
        ORDER BY day_key ASC
      `,
      // Push broadcasts from CMS activity log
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
      // Push subscriptions count
      sql`SELECT count(*)::int as count FROM push_subscriptions`,
    ]);

    // Helper to process row sets into TrafficPeriodData
    function processPeriod(rows: any[]): TrafficPeriodData {
      // Exclude admin CMS browsing from visitor counts if desired, or keep general
      const publicRows = rows.filter((r) => !r.is_admin);
      const totalViews = publicRows.length;
      const sessionSet = new Set<string>();
      let pushVisits = 0;
      let mobileCount = 0;

      const pathMap: Record<string, { views: number; sessions: Set<string> }> = {};
      const deviceMap: Record<string, number> = {};
      const browserMap: Record<string, number> = {};
      const refMap: Record<string, number> = {};

      for (const r of publicRows) {
        if (r.session_id) sessionSet.add(r.session_id);

        const p = r.path || "/";
        if (!pathMap[p]) pathMap[p] = { views: 0, sessions: new Set() };
        pathMap[p].views++;
        if (r.session_id) pathMap[p].sessions.add(r.session_id);

        const dev = (r.device_type || "desktop").toLowerCase();
        deviceMap[dev] = (deviceMap[dev] || 0) + 1;
        if (dev === "mobile" || dev === "tablet") mobileCount++;

        const br = r.browser || "Other";
        browserMap[br] = (browserMap[br] || 0) + 1;

        const ref = r.referrer || "Direct / Bookmarks";
        refMap[ref] = (refMap[ref] || 0) + 1;
        if (ref === "Push Notification") pushVisits++;
      }

      // Top pages sorted
      const topPages: PageStatItem[] = Object.entries(pathMap)
        .map(([path, data]) => {
          const meta = getPageMeta(path);
          return {
            path,
            label: meta.label,
            icon: meta.icon,
            views: data.views,
            uniqueSessions: data.sessions.size,
            percentage: totalViews > 0 ? Math.round((data.views / totalViews) * 100) : 0,
          };
        })
        .sort((a, b) => b.views - a.views)
        .slice(0, 8);

      // Devices breakdown
      const devices: TrafficBreakdownItem[] = Object.entries(deviceMap)
        .map(([name, count]) => {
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

      // Browsers breakdown
      const browsers: TrafficBreakdownItem[] = Object.entries(browserMap)
        .map(([name, count]) => ({
          name,
          count,
          percentage: totalViews > 0 ? Math.round((count / totalViews) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      // Referrers breakdown
      const referrers: TrafficBreakdownItem[] = Object.entries(refMap)
        .map(([name, count]) => ({
          name,
          count,
          percentage: totalViews > 0 ? Math.round((count / totalViews) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      const mobilePercentage = totalViews > 0 ? Math.round((mobileCount / totalViews) * 100) : 0;

      return {
        totalViews,
        uniqueSessions: sessionSet.size,
        pushVisits,
        mobilePercentage,
        topPages,
        devices,
        browsers,
        referrers,
      };
    }

    // Process daily trend for the last 14 days
    const dailyMap = new Map<string, { views: number; sessions: number }>();
    for (const r of dailyTrendRows || []) {
      dailyMap.set(r.day_key, { views: Number(r.views), sessions: Number(r.sessions) });
    }

    // Map push alerts to their dates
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
      today: processPeriod(rowsToday),
      sevenDays: processPeriod(rows7d),
      thirtyDays: processPeriod(rows30d),
      allTime: processPeriod(rowsAll),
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
