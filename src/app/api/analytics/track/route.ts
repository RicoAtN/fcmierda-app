import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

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
    const body = await req.json().catch(() => ({}));
    let rawPath = String(body.path || "/").trim();
    if (!rawPath.startsWith("/")) rawPath = "/" + rawPath;

    // Filter out internal Next.js assets or favicon
    if (
      rawPath.startsWith("/_next") ||
      rawPath.startsWith("/api") ||
      rawPath.endsWith(".png") ||
      rawPath.endsWith(".ico") ||
      rawPath.endsWith(".json")
    ) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const ua = req.headers.get("user-agent") || "";
    const rawReferrer = body.referrer || req.headers.get("referer") || "";
    const searchString = String(body.search || "");
    const sessionId = String(body.sessionId || "").slice(0, 64) || null;

    // Check if the visitor is a logged in admin
    const adminCookie = req.cookies.get("admin_username")?.value;
    const isAdmin = Boolean(adminCookie);

    const device = parseDevice(ua);
    const browser = parseBrowser(ua);
    const referrer = parseReferrer(rawReferrer, searchString);

    // Clean normalized path
    const cleanPath = rawPath.split("?")[0] || "/";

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
        ${isAdmin}
      )
    `;

    return NextResponse.json({ ok: true });
  } catch (err) {
    // Fail silently on client tracking to prevent throwing errors on frontend
    console.error("Tracking error:", err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

