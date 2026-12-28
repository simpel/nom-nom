import { prisma } from "@nom-nom/db";
import { APNS_ORIGINS, forgetProviderToken, providerToken, sendAll, type ApnsConfig, type ApnsEnvironment, type ApnsResult } from "./apns";

export type Device = { apnsToken: string; environment: ApnsEnvironment };
export type Push = { payload: unknown; collapseId: string };

// An invite or rating nudge a day stale is noise, not news.
const EXPIRES_AFTER_S = 86_400;

/**
 * Sends one push to every device, sandbox or production host by the token's
 * environment. Dead tokens (410 Unregistered, 400 BadDeviceToken) are deleted.
 * Throws when a device failed for a reason worth retrying (network, 429, 5xx,
 * expired provider token); the collapse id keeps a retried push from showing
 * twice on a device that already got it.
 */
export async function deliver(config: ApnsConfig, devices: Device[], push: Push): Promise<void> {
  const token = await providerToken(config);
  const headers = {
    "apns-topic": config.bundleId,
    "apns-push-type": "alert",
    "apns-priority": "10",
    "apns-collapse-id": push.collapseId,
    "apns-expiration": String(Math.floor(Date.now() / 1000) + EXPIRES_AFTER_S),
  };

  const failures: string[] = [];
  for (const environment of ["sandbox", "production"] as const) {
    const group = devices.filter((d) => d.environment === environment);
    if (!group.length) continue;
    const results = await sendAll(
      APNS_ORIGINS[environment],
      token,
      group.map((d) => ({ deviceToken: d.apnsToken, payload: push.payload, headers })),
    );
    for (const [i, result] of results.entries()) {
      const failure = await handle(group[i], result);
      if (failure) failures.push(failure);
    }
  }
  if (failures.length) throw new Error(`APNs delivery failed, will retry: ${failures.join("; ")}`);
}

/** What one answer means: nothing, a dead token to delete, or a retryable failure (returned). */
async function handle(device: Device, result: ApnsResult | Error): Promise<string | undefined> {
  const label = `${device.environment} ${device.apnsToken.slice(0, 8)}…`;
  if (result instanceof Error) return `${label}: ${result.message}`;
  if (result.status === 200) return undefined;

  if (result.status === 410 || (result.status === 400 && result.reason === "BadDeviceToken")) {
    console.log(`[push] removing dead device token ${label} (${result.reason ?? result.status})`);
    await prisma.deviceToken.deleteMany({ where: { apnsToken: device.apnsToken } });
    return undefined;
  }
  if (result.status === 403 && (result.reason === "ExpiredProviderToken" || result.reason === "InvalidProviderToken")) {
    forgetProviderToken();
    return `${label}: ${result.reason}`;
  }
  if (result.status === 429 || result.status >= 500) return `${label}: ${result.status} ${result.reason ?? ""}`.trim();

  // Anything else (bad topic, payload too large…) won't fix itself on a retry.
  console.error(`[push] APNs rejected ${label}: ${result.status} ${result.reason ?? ""}`);
  return undefined;
}
