import { NextResponse } from "next/server";
import { prisma } from "@nom-nom/db";
import { safeEqual, statusFor, type RevenueCatEvent } from "./status";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * RevenueCat webhook (the old revenuecat-webhook function): mirrors the
 * subscription onto `profiles` so server-side Pro checks agree with the
 * entitlement the app reads on device. RevenueCat sends the value set under
 * Integrations > Webhooks > Authorization header; it must equal
 * REVENUECAT_WEBHOOK_SECRET. Anything acknowledged with 200 is not retried.
 * https://www.revenuecat.com/docs/integrations/webhooks
 */
export async function POST(request: Request) {
  const expected = process.env.REVENUECAT_WEBHOOK_SECRET;
  if (!expected) {
    console.error("[revenuecat] REVENUECAT_WEBHOOK_SECRET is not set; rejecting every call");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!safeEqual(request.headers.get("authorization") ?? "", expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let event: RevenueCatEvent | undefined;
  try {
    event = ((await request.json()) as { event?: RevenueCatEvent } | null)?.event;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!event || typeof event.type !== "string") return NextResponse.json({ error: "Missing event" }, { status: 400 });

  // Sandbox and TestFlight purchases must not grant production Pro. A staging
  // deployment opts in with REVENUECAT_ACCEPT_SANDBOX=true.
  if (event.environment === "SANDBOX" && process.env.REVENUECAT_ACCEPT_SANDBOX !== "true") {
    return NextResponse.json({ ignored: "sandbox" });
  }

  // The app logs in to RevenueCat with the user id. Anything else ($RCAnonymousID:…)
  // has no profile; acknowledge it so RevenueCat doesn't retry.
  const userId = event.app_user_id;
  if (!userId || !UUID.test(userId)) return NextResponse.json({ ignored: "non-uuid app_user_id" });

  const status = statusFor(event);
  if (!status) return NextResponse.json({ ignored: event.type });

  const expiresAt = typeof event.expiration_at_ms === "number" ? new Date(event.expiration_at_ms) : null;
  try {
    const { count } = await prisma.profile.updateMany({
      where: { id: userId },
      data: { subscriptionStatus: status, subscriptionExpiresAt: expiresAt, revenuecatAppUserId: userId },
    });
    if (!count) {
      console.warn(`[revenuecat] no profile for app_user_id ${userId}; ${event.type} dropped`);
      return NextResponse.json({ ignored: "no profile" });
    }
    return NextResponse.json({ success: true, status });
  } catch (error) {
    console.error("[revenuecat] webhook processing failed", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
