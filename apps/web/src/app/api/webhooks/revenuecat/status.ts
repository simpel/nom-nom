import { createHash, timingSafeEqual } from "node:crypto";

export type RevenueCatEvent = {
  type: string;
  app_user_id?: string;
  expiration_at_ms?: number | null;
  environment?: string;
};

export type SubscriptionStatus = "active" | "canceled" | "expired";

// Event types that grant or extend access.
const GRANTING = new Set(["INITIAL_PURCHASE", "RENEWAL", "PRODUCT_CHANGE", "UNCANCELLATION", "NON_RENEWING_PURCHASE"]);

/** The status an event moves a profile to, or null for events that must not change it. */
export function statusFor(event: RevenueCatEvent, now = Date.now()): SubscriptionStatus | null {
  const expired = event.expiration_at_ms != null && event.expiration_at_ms <= now;
  if (event.type === "EXPIRATION") return "expired";
  if (event.type === "CANCELLATION") return expired ? "expired" : "canceled";
  if (GRANTING.has(event.type)) return expired ? "expired" : "active";
  // BILLING_ISSUE (grace period), SUBSCRIPTION_PAUSED, TRANSFER, TEST and anything new:
  // acknowledged, never acted on.
  return null;
}

/** Compares through SHA-256 so neither the length nor the content of the secret short-circuits. */
export function safeEqual(a: string, b: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}
