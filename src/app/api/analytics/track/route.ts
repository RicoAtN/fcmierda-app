import { NextRequest, NextResponse } from "next/server";
import { sql, circuitBreaker } from "@/lib/db";

export const runtime = "nodejs";

const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|whatsapp|facebookexternalhit|facebot|twitterbot|discordbot|telegrambot|linkedinbot|embedly|pinterest|slackbot|headless|lighthouse|vercel|uptimerobot|pingdom|curl|wget|python|go-http-client|applebot|bingpreview|semrush|ahrefs|mj12bot|bytespider|gptbot|claudebot/i;

// Lightweight in-memory server deduplication to block rapid repeat hits from waking Neon
const recentHits = new Map<string, number>();
const SERVER_DEDUPE_MS = 10 * 60 * 1000; // 10 minutes

function isDuplicateHit(key: string): boolean {
  const now = Date.now();
  const prev = recentHits.get(key);
  if (prev && now - prev < SERVER_DEDUPE_MS) {
    return true;
  }
  if (recentHits.size > 500) {
    for (const [k, ts] of recentHits.entries()) {
      if (now - ts >= SERVER_DEDUPE_MS) recentHits.delete(k);
    }
    if (recentHits.size > 500) recentHits.clear();
  }
  recentHits.set(key, now);
  return false;
}

function parseDevice(ua: string): string {
  const lower = ua.toLowerCase();
  if (/ipad|tablet|(android(?!.*mobile))/.test(lower)) {
    return "tablet";
  }
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/.test(lower)) {
    return "mobile";
  }
  return "desktop";
}

function parseBrowser(ua: string): string {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera\//i.test(ua)) return "Opera";
  if (/chrome\//i.test(ua)) return "Chrome";
  if (/firefox\//i.test(ua)) return "Firefox";
  if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) return "Safari";
  return "Other";
}

function parseReferrer(ref: string | null | undefined, search: string): string {
  const searchLower = (search || "").toLowerCase();
  if (searchLower.includes("source=push") || searchLower.includes("utm_source=push")) {
    return "Push Notification";
  }

  if (!ref || ref.trim() === "" || ref === "direct") {
    return "Direct / Bookmarks";
  }

  const refLower = ref.toLowerCase();
  if (refLower.includes("whatsapp")) return "WhatsApp";
  if (refLower.includes("instagram")) return "Instagram";
  if (refLower.includes("facebook") || refLower.includes("fb.com")) return "Facebook";
  if (refLower.includes("google")) return "Google Search";
  if (refLower.includes("t.co") || refLower.includes("twitter") || refLower.includes("x.com")) return "X (Twitter)";
  if (refLower.includes("linkedin")) return "LinkedIn";
  if (refLower.includes("fc-mierda") || refLower.includes("fcmierda")) return "Internal Navigation";

  try {
    const url = new URL(ref);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return "External Link";
  }
}

export async function POST(req: NextRequest) {
  try {
    // Never touch Neon for non-critical telemetry if circuit breaker is open
    if (circuitBreaker.isOpen()) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const ua = req.headers.get("user-agent") || "";
    if (!ua || BOT_UA_REGEX.test(ua)) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    // Skip logged-in admins (excluded from public visitor stats anyway)
    const isAdmin = Boolean(
      req.cookies.get("admin_username")?.value || req.cookies.get("admin_session")?.value
    );
    if (isAdmin) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const body = await req.json().catch(() => ({}));
    let rawPath = String(body.path || "/").trim();
    if (!rawPath.startsWith("/")) rawPath = "/" + rawPath;
    const cleanPath = rawPath.split("?")[0] || "/";

    // Filter out internal Next.js assets, CMS pages, or static files
    if (
      cleanPath.startsWith("/_next") ||
      cleanPath.startsWith("/api") ||
      cleanPath.startsWith("/cms") ||
      cleanPath.endsWith(".png") ||
      cleanPath.endsWith(".ico") ||
      cleanPath.endsWith(".json")
    ) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const rawReferrer = body.referrer || req.headers.get("referer") || "";
    const searchString = String(body.search || "");
    const sessionId = String(body.sessionId || "").slice(0, 64) || null;

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
    const dedupeKey = `${sessionId || ip}:${cleanPath}`;
    if (isDuplicateHit(dedupeKey)) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    const device = parseDevice(ua);
    const browser = parseBrowser(ua);
    const referrer = parseReferrer(rawReferrer, searchString);

    await sql`
      INSERT INTO page_views (
        path,
        device_type,
        browser,
        referrer,
        session_id,
        is_admin
      ) VALUES (
        ${cleanPath},
        ${device},
        ${browser},
        ${referrer},
        ${sessionId},
        false
      )
    `;

    return NextResponse.json({ ok: true });
  } catch (err) {
    // Fail silently on client tracking to prevent throwing errors on frontend
    console.error("Tracking error:", err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
