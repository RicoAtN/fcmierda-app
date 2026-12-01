import webpush from "web-push";
import { sql } from "@/lib/db";
import { logCmsActivity } from "@/lib/cms-logger";

const DEFAULT_VAPID_SUBJECT = "mailto:fcmierdaofficial@gmail.com";
const DEFAULT_VAPID_PUBLIC_KEY =
  "BFX4DWhXbZcIGVG_AzLcljZcTGydrXgIGBpSNRDjoNFIH5rKdHsbDkYrxXQshLD_y6sKwBh1d5N6m1z4LiG_Wk0";
const DEFAULT_VAPID_PRIVATE_KEY =
  "2C2Ia-kuJiI3AimqTusRYpvKTwNVGhVfVhIQSlEcY9Q";

let vapidInitialized = false;

export function ensureVapidConfigured() {
  if (vapidInitialized) return;
  const subject = process.env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY || DEFAULT_VAPID_PRIVATE_KEY;

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidInitialized = true;
  } catch (err) {
    console.error("[push-server] Error setting VAPID details:", err);
  }
}

export interface BroadcastPushParams {
  title: string;
  body: string;
  url: string;
  topic?: string;
  adminUsername?: string;
  req?: Request | any;
}

export async function dispatchPushBroadcast({
  title,
  body,
  url,
  topic = "fcmierda-match",
  adminUsername,
  req,
}: BroadcastPushParams): Promise<{ total: number; sent: number; removed: number }> {
  ensureVapidConfigured();

  const subscriptions = (await sql`
    SELECT id, endpoint, p256dh, auth FROM push_subscriptions
  `) as { id: number; endpoint: string; p256dh: string; auth: string }[];

  if (subscriptions.length === 0) {
    return { total: 0, sent: 0, removed: 0 };
  }

  const notificationPayload = JSON.stringify({
    title,
    body,
    icon: "/FCMierda-team-logo.png",
    badge: "/FCMierda-team-logo.png",
    url,
  });

  let sentCount = 0;
  const expiredIds: number[] = [];

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationPayload,
          {
            TTL: 86400,
            urgency: "high",
            topic,
          }
        );
        sentCount++;
      } catch (error: any) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          expiredIds.push(sub.id);
        } else {
          console.error(
            `[push-server] Push delivery failed for subscription ${sub.id}:`,
            error?.statusCode || error
          );
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    try {
      await sql`
        DELETE FROM push_subscriptions WHERE id = ANY(${expiredIds}::int[])
      `;
    } catch (deleteError) {
      console.error("[push-server] Failed to clean up expired subscriptions:", deleteError);
    }
  }

  await logCmsActivity({
    action_type: "BROADCAST",
    module: "push_broadcast",
    entity_title: title,
    admin_username: adminUsername,
    details: {
      title,
      body,
      url,
      recipients_sent: sentCount,
      total_subscribers: subscriptions.length,
    },
    req,
  });

  return {
    total: subscriptions.length,
    sent: sentCount,
    removed: expiredIds.length,
  };
}
