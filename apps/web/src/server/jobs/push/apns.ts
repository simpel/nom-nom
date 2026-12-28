import http2 from "node:http2";
import { SignJWT, importPKCS8 } from "jose";

/**
 * Apple Push Notification service over HTTP/2 with a token (.p8) key.
 * https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns
 */

export type ApnsConfig = { keyId: string; teamId: string; privateKey: string; bundleId: string };
export type ApnsEnvironment = "sandbox" | "production";
export type ApnsRequest = { deviceToken: string; payload: unknown; headers: Record<string, string> };
export type ApnsResult = { status: number; reason?: string };

export const APNS_ORIGINS: Record<ApnsEnvironment, string> = {
  sandbox: "https://api.sandbox.push.apple.com",
  production: "https://api.push.apple.com",
};

/** APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY (the .p8, literal \n allowed), APNS_BUNDLE_ID; null when unset. */
export function apnsConfig(): ApnsConfig | null {
  const keyId = process.env.APNS_KEY_ID?.trim();
  const teamId = process.env.APNS_TEAM_ID?.trim();
  const privateKey = process.env.APNS_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!keyId || !teamId || !privateKey) return null;
  return { keyId, teamId, privateKey, bundleId: process.env.APNS_BUNDLE_ID?.trim() || "se.joelsanden.nomnom" };
}

// Apple accepts a provider token for an hour and refuses new ones more often
// than every 20 minutes (TooManyProviderTokenUpdates), so one is kept ~50 min.
const TOKEN_TTL_MS = 50 * 60 * 1000;
let cached: { id: string; token: string; at: number } | undefined;

/** The ES256 provider JWT (header kid, claims iss + iat), reused while it is fresh. */
export async function providerToken(config: ApnsConfig, now = Date.now()): Promise<string> {
  const id = `${config.teamId}:${config.keyId}:${config.privateKey.length}`;
  if (cached?.id === id && now - cached.at < TOKEN_TTL_MS) return cached.token;
  const key = await importPKCS8(config.privateKey, "ES256");
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: config.keyId })
    .setIssuer(config.teamId)
    .setIssuedAt(Math.floor(now / 1000))
    .sign(key);
  cached = { id, token, at: now };
  return token;
}

/** Drops the cached token, after APNs called it expired or invalid. */
export function forgetProviderToken(): void {
  cached = undefined;
}

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Sends every request over one HTTP/2 connection to `origin`. Each entry of
 * the result is APNs' answer, or the Error that kept the request from one.
 */
export async function sendAll(origin: string, token: string, requests: ApnsRequest[]): Promise<(ApnsResult | Error)[]> {
  const session = http2.connect(origin);
  // A connection error fails the open streams, which report it one by one.
  session.on("error", () => {});
  try {
    return await Promise.all(
      requests.map((request) => sendOne(session, token, request).catch((error: unknown) => (error instanceof Error ? error : new Error(String(error))))),
    );
  } finally {
    session.close();
  }
}

function sendOne(session: http2.ClientHttp2Session, token: string, request: ApnsRequest): Promise<ApnsResult> {
  return new Promise((resolve, reject) => {
    const stream = session.request({
      ":method": "POST",
      ":path": `/3/device/${encodeURIComponent(request.deviceToken)}`,
      authorization: `bearer ${token}`,
      "content-type": "application/json",
      ...request.headers,
    });
    let status = 0;
    let body = "";
    stream.setEncoding("utf8");
    stream.setTimeout(REQUEST_TIMEOUT_MS, () => {
      reject(new Error("APNs request timed out"));
      stream.close(http2.constants.NGHTTP2_CANCEL);
    });
    stream.on("response", (headers) => {
      status = Number(headers[":status"]);
    });
    stream.on("data", (chunk: string) => {
      body += chunk;
    });
    stream.on("end", () => resolve({ status, reason: reasonOf(body) }));
    stream.on("error", reject);
    stream.end(JSON.stringify(request.payload));
  });
}

/** APNs explains a failure as {"reason":"…"}. */
function reasonOf(body: string): string | undefined {
  if (!body.trim()) return undefined;
  try {
    const reason = (JSON.parse(body) as { reason?: unknown }).reason;
    return typeof reason === "string" ? reason : undefined;
  } catch {
    return body.trim();
  }
}
